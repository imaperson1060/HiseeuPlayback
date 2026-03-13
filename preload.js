const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("electronAPI", {
	startStream: rtspUrl => ipcRenderer.invoke("start-stream", rtspUrl),
	stopStream: streamId => ipcRenderer.invoke("stop-stream", streamId),
	restartApp: () => ipcRenderer.invoke("restart-app"),
	digestFetch: (url, options) => ipcRenderer.invoke("digest-fetch", url, options),
});
