const { app, BrowserWindow, ipcMain } = require("electron");
const path = require("path");
const StreamingServer = require("./streaming-server");
const DigestClient = require("digest-fetch").default;

// Handle Windows installer events (squirrel)
if (require("electron-squirrel-startup")) {
	process.exit(0);
}

let mainWindow;
const streamingServer = new StreamingServer();
let activeStreamIds = new Set();

function createWindow() {
	mainWindow = new BrowserWindow({
		width: 1200, height: 800,
		webPreferences: {
			preload: path.join(__dirname, "preload.js"),
			nodeIntegration: false,
			contextIsolation: true
		},
		autoHideMenuBar: true
	});
	mainWindow.loadFile("index.html");
	mainWindow.on("closed", () => { mainWindow = null; });
}

// IPC Handlers
ipcMain.handle("start-stream", async (event, rtspUrl) => {
	try {
		const result = await streamingServer.start(rtspUrl);
		if (result.success) {
			activeStreamIds.add(result.streamId);
			console.log(`[Main] Active streams: ${[...activeStreamIds].join(", ")}`);
		}
		return result;
	} catch (error) {
		console.error("Error starting stream:", error);
		return {
			success: false,
			error: error.message,
		};
	}
});

ipcMain.handle("stop-stream", (event, streamId) => {
	try {
		const result = streamingServer.stopStream(streamId);
		if (result) {
			activeStreamIds.delete(streamId);
			console.log(`[Main] Active streams: ${activeStreamIds.size > 0 ? [...activeStreamIds].join(", ") : "none"}`);
		}
		return { success: result };
	} catch (error) {
		console.error("Error stopping stream:", error);
		return { success: false };
	}
});

ipcMain.handle("digest-fetch", async (event, url, options = {}) => {
	try {
		const client = new DigestClient(options.username || "", options.password || "");
		const response = await client.fetch(url, options);
		const data = await response.text();
		return { success: true, status: response.status, headers: Object.fromEntries(response.headers.entries()), body: data };
	} catch (error) {
		return { success: false, error: error.message };
	}
});

ipcMain.handle("restart-app", async () => {
	await streamingServer.stop();
	app.relaunch();
	app.quit();
});

app.on("ready", createWindow);