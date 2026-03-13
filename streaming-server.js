const { spawn, execSync } = require("child_process");
const express = require("express");

class Stream {
	constructor(streamId) {
		this.streamId = streamId;
		this.ffmpegProcess = null;
		this.activeConnections = new Set();
	}

	startFFmpeg(rtspUrl, initialRes) {
		const args = [
			"-rtsp_transport", "tcp",
			"-i", rtspUrl,
			"-c:v", "mjpeg",	// Motion JPEG codec
			"-q:v", "3",		// Quality (1-31, lower is better)
			"-f", "image2pipe",	// Output JPEG frames
			"pipe:1"			// Output to stdout
		];

		console.log(`[Stream ${this.streamId}] Starting FFmpeg with args:`, args.join(" "));
		this.ffmpegProcess = spawn("ffmpeg", args, { stdio: ["ignore", "pipe", "pipe"] });

		// Set up response headers for MJPEG
		initialRes.writeHead(200, {
			"Content-Type": "multipart/x-mixed-replace; boundary=BOUNDARY",
			"Connection": "keep-alive",
			"Cache-Control": "no-cache",
			"Pragma": "no-cache"
		});

		this.activeConnections.add(initialRes);

		// Parse JPEG frames from FFmpeg and wrap with MJPEG boundaries
		let buffer = Buffer.alloc(0);
		this.ffmpegProcess.stdout.on("data", chunk => {
			buffer = Buffer.concat([buffer, chunk]);

			let jpegStart, jpegEnd;
			while ((jpegStart = buffer.indexOf(Buffer.from([0xFF, 0xD8, 0xFF]))) != -1) {
				jpegEnd = buffer.indexOf(Buffer.from([0xFF, 0xD9]), jpegStart);
				if (jpegEnd == -1) break;

				jpegEnd += 2;
				const jpegFrame = buffer.slice(jpegStart, jpegEnd);
				buffer = buffer.slice(jpegEnd);

				// Write MJPEG boundary and frame to initial client
				try {
					initialRes.write("--BOUNDARY\r\n");
					initialRes.write("Content-Type: image/jpeg\r\n");
					initialRes.write(`Content-Length: ${jpegFrame.length}\r\n\r\n`);
					initialRes.write(jpegFrame);
					initialRes.write("\r\n");
				} catch (err) {
					console.log(`[Stream ${this.streamId}] Error writing frame:`, err.message);
				}

				// Emit frame event for other connected clients
				this.activeConnections.forEach(res => {
					if (res != initialRes) {
						try {
							res.write("--BOUNDARY\r\n");
							res.write("Content-Type: image/jpeg\r\n");
							res.write(`Content-Length: ${jpegFrame.length}\r\n\r\n`);
							res.write(jpegFrame);
							res.write("\r\n");
						} catch (err) {
							console.log(`[Stream ${this.streamId}] Error writing frame to client:`, err.message);
						}
					}
				});
			}
		});

		// Track connection lifecycle
		initialRes.on("close", () => {
			console.log(`[Stream ${this.streamId}] Client disconnected`);
			this.activeConnections.delete(initialRes);
		});
		initialRes.on("error", () => this.activeConnections.delete(initialRes));

		this.ffmpegProcess.stderr.on("data", data => {
			const message = data.toString().trim();
			if (message.length > 0) console.log(`[Stream ${this.streamId} FFmpeg] ${message}`);
		});

		this.ffmpegProcess.on("close", code => console.log(`[Stream ${this.streamId}] FFmpeg exited with code ${code}`));

		console.log(`[Stream ${this.streamId}] Ready for playback`);
	}

	pipeToNewClient(res) {
		if (!this.ffmpegProcess || !this.ffmpegProcess.stdout) return res.status(503).send("Stream not available");

		res.writeHead(200, {
			"Content-Type": "multipart/x-mixed-replace; boundary=BOUNDARY",
			"Connection": "keep-alive",
			"Cache-Control": "no-cache",
			"Pragma": "no-cache"
		});

		this.activeConnections.add(res);

		res.on("close", () => {
			console.log(`[Stream ${this.streamId}] Client disconnected`);
			this.activeConnections.delete(res);
		});
		res.on("error", () => this.activeConnections.delete(res));
	}

	kill() {
		console.log(`[Stream ${this.streamId}] Stopping...`);

		// Close all client connections
		console.log(`[Stream ${this.streamId}] Closing ${this.activeConnections.size} connections`);
		this.activeConnections.forEach((res) => {
			try { res.end(); }
			catch (err) {}
		});
		this.activeConnections.clear();

		// Unpipe stdout
		if (this.ffmpegProcess && this.ffmpegProcess.stdout) {
			try {
				this.ffmpegProcess.stdout.unpipe();
				this.ffmpegProcess.stdout.pause();
				this.ffmpegProcess.stdout.destroy();
			} catch (err) {
				console.log(`[Stream ${this.streamId}] Error unpiping stdout:`, err.message);
			}
		}

		if (!this.ffmpegProcess) return;

		const pid = this.ffmpegProcess.pid;
		console.log(`[Stream ${this.streamId}] Killing FFmpeg (PID: ${pid})`);

		try {
			process.kill(pid, "SIGKILL");
			console.log(`[Stream ${this.streamId}] Sent SIGKILL`);
		} catch (err) {
			try {
				if (process.platform == "win32") {
					execSync(`taskkill /PID ${pid} /F /T`, { stdio: "ignore" });
					console.log(`[Stream ${this.streamId}] Used taskkill`);
				} else {
					execSync(`kill -9 ${pid}`, { stdio: "ignore" });
					console.log(`[Stream ${this.streamId}] Used kill -9`);
				}
			} catch (err) {
				console.error(`[Stream ${this.streamId}] Kill failed:`, err.message);
			}
		}

		try { this.ffmpegProcess.kill("SIGKILL"); }
		catch (err) {}

		this.ffmpegProcess = null;
		console.log(`[Stream ${this.streamId}] Cleanup complete`);
	}
}

// Main streaming server class
class StreamingServer {
	constructor() {
		this.streams = new Map();
		this.urlStreams = new Map();
		this.expressServer = null;
		this.nextStreamId = 1;
	}

	async start(rtspUrl) {
		return new Promise((resolve, reject) => {
			try {
				if (!this.expressServer) this._initializeExpressServer().then(() => this._startNewStream(rtspUrl, resolve, reject)).catch(reject);
				else this._startNewStream(rtspUrl, resolve, reject);
			} catch (error) {
				console.error("[Streaming] Initialization error:", error);
				reject(error);
			}
		});
	}

	_initializeExpressServer() {
		return new Promise((resolve, reject) => {
			const app = express();

			// Dynamic route for each stream
			app.get("/stream/:streamId", (req, res) => {
				const streamId = parseInt(req.params.streamId);
				console.log(`[Streaming] Client connected to stream ${streamId}`);

				const stream = this.streams.get(streamId);
				if (!stream) return res.status(404).send("Stream not found");

				// If FFmpeg not started yet, start it with first client
				if (!stream.ffmpegProcess) stream.startFFmpeg(stream.rtspUrl, res);
				else stream.pipeToNewClient(res);
			});

			this.expressServer = app.listen(0, "localhost", () => {
				const port = this.expressServer.address().port;
				console.log(`[Streaming] HTTP server listening on port ${port}`);
				resolve(port);
			});

			this.expressServer.on("error", err => {
				console.error("[Streaming] Server error:", err);
				reject(err);
			});
		});
	}

	_startNewStream(rtspUrl, resolve, reject) {
		// Check if a stream with this URL already exists
		if (this.urlStreams.has(rtspUrl)) {
			const streamId = this.urlStreams.get(rtspUrl);
			const port = this.expressServer.address().port;
			const streamUrl = `http://localhost:${port}/stream/${streamId}`;
			console.log(`[Streaming] Fallback to existing stream for URL: ID=${streamId}, URL=${streamUrl}`);
			resolve({ success: true, streamId, streamUrl, port, fallback: true });
			return;
		}

		const streamId = this.nextStreamId++;
		const stream = new Stream(streamId);
		stream.rtspUrl = rtspUrl; // Store URL for later FFmpeg start

		this.streams.set(streamId, stream);
		this.urlStreams.set(rtspUrl, streamId);

		const port = this.expressServer.address().port;
		const streamUrl = `http://localhost:${port}/stream/${streamId}`;

		console.log(`[Streaming] New stream created: ID=${streamId}, URL=${streamUrl}`);

		resolve({ success: true, streamId, streamUrl, port });
	}

	stopStream(streamId) {
		const stream = this.streams.get(streamId);
		if (!stream) {
			console.error(`[Streaming] Stream ${streamId} not found`);
			return false;
		}

		if (stream.rtspUrl) this.urlStreams.delete(stream.rtspUrl);

		stream.kill();
		this.streams.delete(streamId);

		console.log(`[Streaming] Stream ${streamId} stopped`);
		return true;
	}

	stop() {
		return new Promise((resolve) => {
			console.log("[Streaming] Stopping all streams...");

			this.streams.forEach(stream => stream.kill());
			this.streams.clear();
			this.urlStreams.clear();

			if (this.expressServer) {
				this.expressServer.close(() => {
					console.log("[Streaming] HTTP server closed");
					this.expressServer = null;
					resolve();
				});
				setTimeout(() => {
					console.log("[Streaming] Cleanup timeout");
					this.expressServer = null;
					resolve();
				}, 1000);
			} else {
				resolve();
			}
		});
	}
}

module.exports = StreamingServer;