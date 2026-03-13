class HiseeuService {
	constructor(ipAddress, port = 80, username = "", password = "") {
		this.ipAddress = ipAddress;
		this.port = port;
		this.username = username;
		this.password = password;
		this.baseUrl = `http://${ipAddress}:${port}/LAPI/V1.0`;
	}

	async getDeviceInfo() {
		try {
			const response = await window.electronAPI.digestFetch(`${this.baseUrl}/System/DeviceInfo`, { username: this.username, password: this.password });
			if (!response.success) return { success: false, error: response.error };
			if (response.status != 200) return { success: false, error: `HTTP error! status: ${response.status}` };

			const data = JSON.parse(response.body);
			return { success: true, data: data.Response.Data };
		} catch (error) {
			console.error("getDeviceInfo error:", error);
			return { success: false, error: error.message };
		}
	}

	async testConnection() {
		try {
			const info = await this.getDeviceInfo();
			if (info.success) return { success: true, message: "Connection successful" };
			else return { success: false, message: `Failed to connect: ${info.error}` };
		} catch (error) {
			return { success: false, message: `Connection error: ${error.message}` };
		}
	}

	updateSettings(ipAddress, port, username, password) {
		this.ipAddress = ipAddress;
		this.port = port;
		this.username = username;
		this.password = password;
		this.baseUrl = `http://${ipAddress}:${port}/LAPI/V1.0`;
	}

    async getCameraList() {
		try {
			const response = await window.electronAPI.digestFetch(`${this.baseUrl}/Channels/System/ChannelDetailInfos`, { username: this.username, password: this.password });
			if (!response.success) return { success: false, error: response.error };
			if (response.status != 200) return { success: false, error: `HTTP error! status: ${response.status}` };

			const data = JSON.parse(response.body);
			return { success: true, data: data.Response.Data };
		} catch (error) {
			console.error("getCameraList error:", error);
			return { success: false, error: error.message };
		}
    }

	async getCameraStreamURL(cameraID) {
		try {
			const response = await window.electronAPI.digestFetch(`${this.baseUrl}/Channels/${cameraID}/Media/Video/Streams/1/LiveStreamURL`, { username: this.username, password: this.password });
			if (!response.success) return { success: false, error: response.error };
			if (response.status != 200) return { success: false, error: `HTTP error! status: ${response.status}` };

			const data = JSON.parse(response.body);
			const streamUrl = `${data.Response.Data.URL.substr(0, 7)}${this.username}:${this.password}@${data.Response.Data.URL.substr(7)}`;
			return { success: true, streamUrl };
		} catch (error) {
			console.error("getCameraStreamURL error:", error);
			return { success: false, error: error.message };
		}
	}
}

if (typeof module != "undefined" && module.exports) module.exports = HiseeuService;