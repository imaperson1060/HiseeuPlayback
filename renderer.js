class CameraApp {
	constructor() {
		this.currentLayout = "1x1";
		this.activeStreams = [];
		this.selectedCameraId = null;
		this.focusedCameraId = null; // Track which camera is focused (temp 1x1)
		this.dvrSettings = { ipAddress: "", port: "", username: "", password: "" };

		this.dvrService = new HiseeuService("", 80);

		this.statusTimeout = null;

		this._initializeElements();
		this._attachEventListeners();
		this._renderGrid();
		this._setTabsEnabled(false);
		this._loadSettings();
	}

	_initializeElements() {
		this.tabButtons = document.querySelectorAll(".nav-tab");
		this.tabContents = document.querySelectorAll(".tab-content");

		this.cameraList = document.getElementById("cameraList");

		this.cameraGrid = document.getElementById("cameraGrid");
		this.layoutButtons = document.querySelectorAll(".layout-btn");

		this.dvrIpAddressInput = document.getElementById("dvrIpAddress");
		this.dvrPortInput = document.getElementById("dvrPort");
		this.dvrUsernameInput = document.getElementById("dvrUsername");
		this.dvrPasswordInput = document.getElementById("dvrPassword");
		this.testConnectionBtn = document.getElementById("testConnectionBtn");
		this.saveSettingsBtn = document.getElementById("saveSettingsBtn");
		this.clearDataBtn = document.getElementById("clearDataBtn");
		this.settingsStatusDiv = document.getElementById("settingsStatus");
	}

	_attachEventListeners() {
		this.tabButtons.forEach(btn => btn.addEventListener("click", e => this._switchTab(e.target)));

		this.layoutButtons.forEach(btn => btn.addEventListener("click", e => this._changeLayout(e.currentTarget)));

		this.testConnectionBtn.addEventListener("click", () => this._testConnection());
		this.saveSettingsBtn.addEventListener("click", () => this._saveSettings());
		this.clearDataBtn.addEventListener("click", () => this._clearAllData());
	}

	_setTabsEnabled(enabled) {
		const settingsBtn = Array.from(this.tabButtons).find(btn => btn.dataset.tab == "settings");
		const liveViewBtn = Array.from(this.tabButtons).find(btn => btn.dataset.tab == "live-view");
		const playbackBtn = Array.from(this.tabButtons).find(btn => btn.dataset.tab == "playback");

		if (settingsBtn) settingsBtn.disabled = false; // Settings always enabled
		if (liveViewBtn) liveViewBtn.disabled = !enabled;
		if (playbackBtn) playbackBtn.disabled = !enabled;
	}

	_switchTab(button) {
		if (button.disabled) return;

		// Deactivate all tabs
		this.tabButtons.forEach(btn => btn.classList.remove("active"));
		this.tabContents.forEach(content => content.classList.remove("active"));

		// Activate selected tab
		button.classList.add("active");
		const tabId = button.dataset.tab;
		document.getElementById(tabId).classList.add("active");
	}

	_toggleCamera(cameraItem) {
		const dimensions = { "0x0": [0, 0], "1x1": [1, 1], "2x1": [2, 1], "2x2": [2, 2], "2x3": [2, 3], "3x3": [3, 3], "4x3": [4, 3] };
		const currentLayout = this.currentLayout;
		const prevLayout = currentLayout == "1x1" ? "1x1" : Object.keys(dimensions)[Object.keys(dimensions).indexOf(currentLayout) - 1];
		const nextLayout = Object.keys(dimensions)[Object.keys(dimensions).indexOf(currentLayout) + 1];
		const [cols, rows] = dimensions[currentLayout] || [1, 1];
		const [colsPrev, rowsPrev] = dimensions[prevLayout] || [1, 1];
		const maxStreams = cols * rows;
		const minStreams = colsPrev * rowsPrev;

		const cameraId = cameraItem.dataset.cameraId;
		const cameraName = cameraItem.querySelector(".camera-name").textContent;

		const index = this.activeStreams.findIndex(stream => stream.id == cameraId);

		if (index == -1) {
			this.activeStreams.push({ id: cameraId, name: cameraName, streamId: null, streamUrl: null, rtspUrl: null });
			cameraItem.classList.add("selected");
			this._fetchAndStartStream(cameraId);
			if (this.activeStreams.length > maxStreams) this._changeLayout(document.querySelector(`.layout-btn[data-layout="${nextLayout}"]`));
		} else {
			const stream = this.activeStreams[index];
			if (stream.streamId) {
				// Stop stream in streaming service if camera is inactive after 30 seconds
				setTimeout(id => {
					if (!this.activeStreams.find(stream => stream.streamId == id)) window.electronAPI.stopStream(stream.streamId).catch(err => console.error("Error stopping stream:", err));
				}, 30000, stream.streamId);
			}
			this.activeStreams.splice(index, 1);
			cameraItem.classList.remove("selected");

			// Clear focus if removing the focused camera
			if (this.focusedCameraId == cameraId) this.focusedCameraId = null;

			if (this.activeStreams.length <= minStreams) this._changeLayout(document.querySelector(`.layout-btn[data-layout="${prevLayout}"]`));
		}

		this._renderGrid();
	}

	async _fetchAndStartStream(cameraId) {
		try {
			const urlResult = await this.dvrService.getCameraStreamURL(cameraId);
			if (!urlResult.success) return console.error(`Failed to get stream URL for camera ${cameraId}:`, urlResult.error);

			const rtspUrl = urlResult.streamUrl;

			// Start MJPEG stream via streaming server
			const startResult = await window.electronAPI.startStream(rtspUrl);
			if (!startResult.success) return console.error(`Failed to start stream for camera ${cameraId}:`, startResult.error);

			// Update stream with server info
			const stream = this.activeStreams.find(s => s.id == cameraId);
			if (stream) {
				stream.rtspUrl = rtspUrl;
				stream.streamId = startResult.streamId;
				stream.streamUrl = startResult.streamUrl;
				console.log(`Stream started for camera ${cameraId}: ${startResult.streamUrl}`);
				this._renderGrid();
			}
		} catch (error) { console.error(`Error fetching/starting stream for camera ${cameraId}:`, error); }
	}

	_changeLayout(button) {
		// Deactivate all layout buttons
		this.layoutButtons.forEach(btn => btn.classList.remove("active"));

		// Activate selected layout
		if (this.activeStreams.length > 0) {
			button.classList.add("active");
			this.currentLayout = button.dataset.layout;
		} else this.currentLayout = "0x0";

		// Clear focus when layout is changed
		this.focusedCameraId = null;

		this._renderGrid();
	}

	_renderGrid() {
		this.cameraGrid.innerHTML = "";

		let streamsToShow = this.activeStreams;
		let displayLayout = this.currentLayout;

		// If a camera is focused, show only that one in 1x1
		if (this.focusedCameraId) {
			const focusedStream = this.activeStreams.find(stream => stream.id == this.focusedCameraId);
			if (focusedStream) {
				streamsToShow = [focusedStream];
				displayLayout = "1x1";
			} else {
				this.focusedCameraId = null;
				streamsToShow = this.activeStreams;
				displayLayout = this.currentLayout;
			}
		}

		const [cols, rows] = this._getGridDimensions(displayLayout);
		const totalCells = cols * rows;

		this.cameraGrid.classList.remove("layout-1x1", "layout-2x1", "layout-2x2", "layout-2x3", "layout-3x3", "layout-4x3");

		if (displayLayout != "1x1") this.cameraGrid.classList.add(`layout-${displayLayout}`);

		// Create grid items
		for (let i = 0; i < totalCells; i++) {
			const gridItem = document.createElement("div");
			gridItem.className = "camera-grid-item";

			if (i < streamsToShow.length) {
				const stream = streamsToShow[i];
				const videoContent = stream.streamUrl 
					? `<img src="${stream.streamUrl}" alt="${stream.name}" class="stream-image" />`
					: `<span style="color: #666; font-size: 12px;">Loading stream...</span>`;
				
				gridItem.innerHTML = `
					<div class="camera-grid-item-content">
						<div class="camera-grid-item-header">
							<span class="camera-grid-item-name">${stream.name}</span>
							<button class="camera-grid-item-remove" data-camera-id="${stream.id}">×</button>
						</div>
						<div class="camera-grid-item-video">
							${videoContent}
						</div>
					</div>
				`;

				const removeBtn = gridItem.querySelector(".camera-grid-item-remove");
				removeBtn.addEventListener("click", (e) => {
					e.stopPropagation(); // Prevent triggering focus
					const cameraId = removeBtn.dataset.cameraId;
					const cameraElement = document.querySelector(`[data-camera-id="${cameraId}"]`);
					this._toggleCamera(cameraElement);
				});

				const videoArea = gridItem.querySelector(".camera-grid-item-video");
				videoArea.addEventListener("click", () => this._focusCamera(stream.id));
				videoArea.style.cursor = "pointer";
			} else {
				gridItem.classList.add("empty");
				gridItem.textContent = "+ Click camera to add";
			}

			this.cameraGrid.appendChild(gridItem);
		}
	}

	_focusCamera(cameraId) {
		if (this.focusedCameraId == cameraId) this.focusedCameraId = null;
		else this.focusedCameraId = cameraId;
		this._renderGrid();
	}

	_getGridDimensions(layout) {
		const dimensions = {
			"1x1": [1, 1],
			"2x1": [2, 1],
			"2x2": [2, 2],
			"2x3": [2, 3],
			"3x3": [3, 3],
			"4x3": [4, 3]
		};
		return dimensions[layout] || [1, 1];
	}

	_loadSettings() {
		// Load settings from localStorage
		const saved = localStorage.getItem("dvrSettings");
		if (saved) {
			try {
				const settings = JSON.parse(saved);
				this.dvrSettings = {
					ipAddress: settings.ipAddress || "",
					port: settings.port || "",
					username: settings.username || "",
					password: settings.password || ""
				};
				if (this.dvrSettings.ipAddress) {
					this.dvrService.updateSettings(
						this.dvrSettings.ipAddress,
						this.dvrSettings.port || 8000,
						this.dvrSettings.username,
						this.dvrSettings.password
					);
				}
			} catch (error) {
				console.error("Error loading settings:", error);
			}
		}

		this.dvrIpAddressInput.value = this.dvrSettings.ipAddress;
		this.dvrPortInput.value = this.dvrSettings.port;
		this.dvrUsernameInput.value = this.dvrSettings.username;
		this.dvrPasswordInput.value = this.dvrSettings.password;

		if (this.dvrSettings.ipAddress && this.dvrSettings.username && this.dvrSettings.password) {
			this._showSettingsStatus("Verifying saved credentials...", "info");
			this._performConnectionTest(false, true);
		} else {
			const settingsBtn = Array.from(this.tabButtons).find(btn => btn.dataset.tab == "settings");
			if (settingsBtn) this._switchTab(settingsBtn);
		}
	}

	async _loadCameras() {
		try {
			const result = await this.dvrService.getCameraList();
			console.log(result);
			if (!result.success) {
				console.error("Failed to load cameras:", result.error);
				return;
			}

			const data = result.data;
			const cameras = data.DetailInfos || [];

			this.cameraList.innerHTML = "";

			cameras.forEach(camera => {
				if (camera.Status != 1) return;

				const cameraItem = document.createElement("div");
				cameraItem.className = "camera-item";
				cameraItem.dataset.cameraId = camera.ID;

				const isDisconnected = !camera.AccessProtocol;
				const statusClass = isDisconnected ? "offline" : "online";

				cameraItem.innerHTML = `
					<span class="camera-name">${camera.Name}</span>
					<span class="camera-status ${statusClass}">●</span>
				`;

				cameraItem.addEventListener("click", () => this._toggleCamera(cameraItem));

				this.cameraList.appendChild(cameraItem);
			});

			console.log(`Loaded ${cameras.length} cameras from DVR`);
		} catch (error) {
			console.error("Error loading cameras:", error);
		}
	}

	_showSettingsStatus(message, type) {
		if (this.statusTimeout) clearTimeout(this.statusTimeout);

		// type can be "info", "success", or "error"
		this.settingsStatusDiv.textContent = message;
		this.settingsStatusDiv.className = `settings-status ${type}`;

		this.statusTimeout = setTimeout(() => {
			this.settingsStatusDiv.className = "settings-status";
			this.statusTimeout = null;
		}, 5000);
	}

	async _testConnection() {
		const ipAddress = this.dvrIpAddressInput.value.trim();
		const username = this.dvrUsernameInput.value.trim();
		const password = this.dvrPasswordInput.value.trim();

		if (!ipAddress || !username || !password) {
			this._showSettingsStatus("Please fill in all required fields", "error");
			return;
		}

		this.testConnectionBtn.disabled = true;
		await this._performConnectionTest(true, false);
	}

	async _performConnectionTest(showLoadingState = true, enableTabsOnSuccess = false) {
		const ipAddress = this.dvrIpAddressInput.value.trim();
		const port = this.dvrPortInput.value.trim();
		const username = this.dvrUsernameInput.value.trim();
		const password = this.dvrPasswordInput.value.trim();

		if (showLoadingState) this._showSettingsStatus("Testing connection...", "info");

		try {
			const result = await this._verifyDVRConnection(ipAddress, port, username, password);
			if (result.success) {
				this._showSettingsStatus("Connection test successful ✓", "success");
				if (enableTabsOnSuccess) {
					this._setTabsEnabled(true);
					// Load cameras from DVR when connection succeeds and tabs are being enabled
					await this._loadCameras();
				}
				return true;
			} else {
				this._showSettingsStatus(`Connection failed: ${result.message}`, "error");
				if (enableTabsOnSuccess) {
					this._setTabsEnabled(false);
					const settingsBtn = Array.from(this.tabButtons).find(btn => btn.dataset.tab == "settings");
					if (settingsBtn) this._switchTab(settingsBtn);
				}
				return false;
			}
		} catch (error) {
			this._showSettingsStatus(`Connection error: ${error.message}`, "error");
			if (enableTabsOnSuccess) this._setTabsEnabled(false);
			return false;
		} finally {
			if (showLoadingState) this.testConnectionBtn.disabled = false;
		}
	}

	async _saveSettings() {
		const ipAddress = this.dvrIpAddressInput.value.trim();
		const port = this.dvrPortInput.value.trim();
		const username = this.dvrUsernameInput.value.trim();
		const password = this.dvrPasswordInput.value.trim();

		if (!ipAddress || !username || !password) return this._showSettingsStatus("Please fill in all fields", "error");

		this.saveSettingsBtn.disabled = true;

		const testSuccess = await this._performConnectionTest(true, true);
		if (!testSuccess) return (this.saveSettingsBtn.disabled = false);

		try {
			const result = await this._persistDVRSettings(ipAddress, port || 80, username, password);

			if (result.success) {
				this.dvrSettings.ipAddress = ipAddress;
				this.dvrSettings.port = port || 80;
				this.dvrSettings.username = username;
				this.dvrSettings.password = password;
				this._showSettingsStatus("Settings saved successfully ✓", "success");
			} else {
				this._showSettingsStatus(`Save failed: ${result.message}`, "error");
				this._setTabsEnabled(false);
			}
		} catch (error) {
			this._showSettingsStatus(`Save error: ${error.message}`, "error");
			this._setTabsEnabled(false);
		} finally {
			this.saveSettingsBtn.disabled = false;
		}
	}

	async _clearAllData() {
		const confirmed = confirm("Are you sure you want to clear all saved data? This will delete your DVR settings and restart the app.");
		if (!confirmed) return;

		try {
			localStorage.removeItem("dvrSettings");
			this.dvrSettings = { ipAddress: "", port: "", username: "", password: "" };

			// Show status and restart
			this._showSettingsStatus("Clearing all data...", "info");
			this.clearDataBtn.disabled = true;

			// Wait a moment for user to see the message, then restart
			setTimeout(async () => await window.electronAPI.restartApp(), 1000);
		} catch (error) { this._showSettingsStatus(`Error clearing data: ${error.message}`, "error"); }
	}

	async _verifyDVRConnection(ipAddress, port, username, password) {
		const tempService = new HiseeuService(ipAddress, port || 80, username, password);
		const result = await tempService.testConnection();
		return result;
	}

	async _persistDVRSettings(ipAddress, port, username, password) {
		try {
			const settings = { ipAddress, port, username, password };
			localStorage.setItem("dvrSettings", JSON.stringify(settings));
			this.dvrService.updateSettings(ipAddress, port, username, password);
			return { success: true, message: "Settings saved successfully" };
		} catch (error) {
			return { success: false, message: `Failed to save settings: ${error.message}` };
		}
	}
}

// Initialize app when DOM is ready
document.addEventListener("DOMContentLoaded", () => {
	new CameraApp();
});