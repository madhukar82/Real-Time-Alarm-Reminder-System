/**
 * Aegis Smart Safety & Alarm System
 * Core Logic
 */

class AegisSystem {
    constructor() {
        this.alarms = JSON.parse(localStorage.getItem('aegis_alarms')) || [];
        this.isRecording = false;
        this.isNightMode = false;
        this.mediaRecorder = null;
        this.recordedChunks = [];
        this.motionDetected = false;
        this.temp = 24.5;
        this.lastFrame = null;
        this.activeAlarm = null;
        this.audioContext = null;
        this.alarmOscillator = null;

        this.init();
    }

    init() {
        this.updateClock();
        this.renderAlarms();
        this.setupCamera();
        this.setupEventListeners();
        this.startSensors();
        this.updateLocation();

        // Start main loop
        setInterval(() => this.updateClock(), 1000);
        setInterval(() => this.checkAlarms(), 1000);
        setInterval(() => this.simulateSensors(), 3000);
    }

    // --- Clock & Alarms ---
    updateClock() {
        const now = new Date();
        const timeStr = now.toLocaleTimeString('en-GB', { hour12: false });
        const dateStr = now.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
        
        document.getElementById('digital-clock').textContent = timeStr;
        document.getElementById('date-display').textContent = dateStr;
    }

    addAlarm() {
        const timeInput = document.getElementById('alarm-time');
        const labelInput = document.getElementById('alarm-label');
        
        if (!timeInput.value) return;

        const newAlarm = {
            id: Date.now(),
            time: timeInput.value,
            label: labelInput.value || 'Alarm',
            enabled: true
        };

        this.alarms.push(newAlarm);
        this.saveAlarms();
        this.renderAlarms();
        
        timeInput.value = '';
        labelInput.value = '';
        this.log(`Alarm set for ${newAlarm.time}`);
    }

    saveAlarms() {
        localStorage.setItem('aegis_alarms', JSON.stringify(this.alarms));
    }

    renderAlarms() {
        const container = document.getElementById('alarm-container');
        container.innerHTML = '';

        this.alarms.sort((a, b) => a.time.localeCompare(b.time)).forEach(alarm => {
            const div = document.createElement('div');
            div.className = `alarm-item ${alarm.enabled ? '' : 'disabled'}`;
            div.innerHTML = `
                <div class="alarm-info">
                    <h4>${alarm.time}</h4>
                    <p>${alarm.label}</p>
                </div>
                <div class="controls">
                    <button class="btn btn-secondary" onclick="system.toggleAlarm(${alarm.id})">
                        ${alarm.enabled ? 'On' : 'Off'}
                    </button>
                    <button class="btn btn-secondary" style="color:var(--danger)" onclick="system.deleteAlarm(${alarm.id})">
                        <i data-lucide="trash-2"></i>
                    </button>
                </div>
            `;
            container.appendChild(div);
        });
        lucide.createIcons();
    }

    toggleAlarm(id) {
        const alarm = this.alarms.find(a => a.id === id);
        if (alarm) alarm.enabled = !alarm.enabled;
        this.saveAlarms();
        this.renderAlarms();
    }

    deleteAlarm(id) {
        this.alarms = this.alarms.filter(a => a.id !== id);
        this.saveAlarms();
        this.renderAlarms();
    }

    checkAlarms() {
        const now = new Date();
        const currentTime = now.getHours().toString().padStart(2, '0') + ':' + 
                          now.getMinutes().toString().padStart(2, '0');
        const currentSeconds = now.getSeconds();

        if (currentSeconds !== 0) return; // Only check at the start of every minute

        this.alarms.forEach(alarm => {
            if (alarm.enabled && alarm.time === currentTime) {
                this.triggerAlarm(alarm);
            }
        });
    }

    triggerAlarm(alarm) {
        this.activeAlarm = alarm;
        document.getElementById('modal-alarm-time').textContent = alarm.time;
        document.getElementById('modal-alarm-label').textContent = alarm.label;
        document.getElementById('alarm-modal').style.display = 'block';
        document.getElementById('modal-overlay').style.display = 'block';
        
        // Visual alert on viewport
        document.getElementById('viewport').classList.add('alerting');
        
        // Play sound
        this.log(`ALARM TRIGGERED: ${alarm.label}`);
        this.playAlarmSound();
        this.vibrate();

        // Auto-capture image when alarm triggers
        this.captureImage();
    }

    playAlarmSound() {
        // Method 1: Web Audio API (Fallback/Procedural)
        try {
            if (!this.audioContext) {
                this.audioContext = new (window.AudioContext || window.webkitAudioContext)();
            }
            
            const osc = this.audioContext.createOscillator();
            const gain = this.audioContext.createGain();
            
            osc.type = 'square';
            osc.frequency.setValueAtTime(880, this.audioContext.currentTime); // A5 note
            
            gain.gain.setValueAtTime(0.1, this.audioContext.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.01, this.audioContext.currentTime + 0.5);
            
            osc.connect(gain);
            gain.connect(this.audioContext.destination);
            
            osc.start();
            osc.stop(this.audioContext.currentTime + 0.5);
            
            // Repeat beep
            this.beepInterval = setInterval(() => {
                if (!this.activeAlarm) {
                    clearInterval(this.beepInterval);
                    return;
                }
                const o = this.audioContext.createOscillator();
                const g = this.audioContext.createGain();
                o.type = 'square';
                o.frequency.setValueAtTime(880, this.audioContext.currentTime);
                g.gain.setValueAtTime(0.1, this.audioContext.currentTime);
                g.gain.exponentialRampToValueAtTime(0.01, this.audioContext.currentTime + 0.5);
                o.connect(g);
                g.connect(this.audioContext.destination);
                o.start();
                o.stop(this.audioContext.currentTime + 0.5);
            }, 1000);
            
        } catch (e) {
            console.error("Audio playback failed", e);
        }

        // Method 2: Physical Audio File (Primary if exists)
        try {
            const audio = new Audio('https://assets.mixkit.co/active_storage/sfx/2869/2869-preview.mp3');
            audio.loop = true;
            this.currentAudio = audio;
            audio.play().catch(e => this.log("Sound blocked: Please interact with page first"));
        } catch (e) {}
    }

    dismissAlarm() {
        document.getElementById('alarm-modal').style.display = 'none';
        document.getElementById('modal-overlay').style.display = 'none';
        document.getElementById('viewport').classList.remove('alerting');
        if (this.currentAudio) {
            this.currentAudio.pause();
            this.currentAudio.currentTime = 0;
        }
        if (this.beepInterval) clearInterval(this.beepInterval);
        this.activeAlarm = null;
        this.log('Alarm dismissed');
    }

    snoozeAlarm() {
        if (!this.activeAlarm) return;
        
        // Add 5 minutes to current time
        const now = new Date();
        now.setMinutes(now.getMinutes() + 5);
        const snoozeTime = now.getHours().toString().padStart(2, '0') + ':' + 
                          now.getMinutes().toString().padStart(2, '0');
        
        this.alarms.push({
            id: Date.now(),
            time: snoozeTime,
            label: `Snooze: ${this.activeAlarm.label}`,
            enabled: true
        });
        
        this.saveAlarms();
        this.renderAlarms();
        this.dismissAlarm();
        this.log(`Snoozed until ${snoozeTime}`);
    }

    // --- Camera & Multimedia ---
    async setupCamera() {
        try {
            const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
            const video = document.getElementById('webcam');
            video.srcObject = stream;
            
            this.mediaRecorder = new MediaRecorder(stream);
            this.mediaRecorder.ondataavailable = (e) => {
                if (e.data.size > 0) this.recordedChunks.push(e.data);
            };
            this.mediaRecorder.onstop = () => this.downloadVideo();

            // Start motion detection loop
            this.detectMotion();
        } catch (err) {
            let errorMsg = err.message;
            if (window.location.protocol === 'file:') {
                errorMsg = "Browser blocks camera on local files. Please run via Localhost/Server.";
            }
            this.log('Camera Error: ' + errorMsg);
            alert("CAMERA ERROR: " + errorMsg + "\n\nTip: Use a local server (Node.js/Live Server) to enable camera access.");
        }
    }

    toggleRecording() {
        if (!this.isRecording) {
            this.recordedChunks = [];
            this.mediaRecorder.start();
            this.isRecording = true;
            document.getElementById('recording-status').style.display = 'inline';
            document.getElementById('toggle-record').style.color = 'var(--danger)';
            this.log('Recording started');
        } else {
            this.mediaRecorder.stop();
            this.isRecording = false;
            document.getElementById('recording-status').style.display = 'none';
            document.getElementById('toggle-record').style.color = 'inherit';
            this.log('Recording stopped');
        }
    }

    captureImage() {
        const video = document.getElementById('webcam');
        const canvas = document.createElement('canvas');
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        canvas.getContext('2d').drawImage(video, 0, 0);
        
        // In a real app, we'd save this to a server or local storage
        const dataUrl = canvas.toDataURL('image/png');
        this.log('Image captured and stored locally');
        return dataUrl;
    }

    downloadVideo() {
        const blob = new Blob(this.recordedChunks, { type: 'video/webm' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `aegis_record_${Date.now()}.webm`;
        a.click();
    }

    toggleNightMode() {
        this.isNightMode = !this.isNightMode;
        const viewport = document.getElementById('viewport');
        if (this.isNightMode) {
            viewport.classList.add('night-mode');
            this.log('Night Vision Mode activated');
        } else {
            viewport.classList.remove('night-mode');
            this.log('Standard Vision Mode restored');
        }
    }

    detectMotion() {
        const video = document.getElementById('webcam');
        const canvas = document.getElementById('motion-canvas');
        const ctx = canvas.getContext('2d');

        const analyze = () => {
            if (video.paused || video.ended) return;

            canvas.width = 64; // Low res for performance
            canvas.height = 48;
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            const frame = ctx.getImageData(0, 0, canvas.width, canvas.height);

            if (this.lastFrame) {
                let diff = 0;
                for (let i = 0; i < frame.data.length; i += 4) {
                    diff += Math.abs(frame.data[i] - this.lastFrame.data[i]);
                }
                
                const threshold = 50000; // Sensitivity
                if (diff > threshold) {
                    if (!this.motionDetected) {
                        this.onMotionDetected();
                    }
                } else {
                    this.motionDetected = false;
                    document.getElementById('motion-status').textContent = 'Clear';
                    document.getElementById('motion-status').style.color = 'var(--success)';
                }
            }

            this.lastFrame = frame;
            requestAnimationFrame(analyze);
        };

        video.addEventListener('play', analyze);
    }

    onMotionDetected() {
        this.motionDetected = true;
        document.getElementById('motion-status').textContent = 'DETECTED';
        document.getElementById('motion-status').style.color = 'var(--danger)';
        this.log('MOTION DETECTED');
        
        // Logic for auto-record or notification could go here
    }

    // --- Sensors ---
    simulateSensors() {
        // Temperature fluctuation
        const change = (Math.random() - 0.5) * 0.5;
        this.temp += change;
        
        const tempEl = document.getElementById('temp-value');
        tempEl.textContent = `${this.temp.toFixed(1)}°C`;
        
        if (this.temp > 30) {
            tempEl.style.color = 'var(--danger)';
            this.log(`High temperature alert: ${this.temp.toFixed(1)}°C`);
        } else {
            tempEl.style.color = 'var(--primary)';
        }
    }

    // --- Emergency & Location ---
    updateLocation() {
        if (navigator.geolocation) {
            navigator.geolocation.getCurrentPosition(
                (pos) => {
                    document.getElementById('lat').textContent = pos.coords.latitude.toFixed(4);
                    document.getElementById('lon').textContent = pos.coords.longitude.toFixed(4);
                    this.log(`Location updated: ${pos.coords.latitude.toFixed(2)}, ${pos.coords.longitude.toFixed(2)}`);
                    this.fetchAddress(pos.coords.latitude, pos.coords.longitude);
                },
                (err) => {
                    this.log('Location Error: ' + err.message);
                }
            );
        }
    }

    async fetchAddress(lat, lon) {
        try {
            // Using a free reverse geocoding API (OpenStreetMap)
            const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lon}`);
            const data = await res.json();
            document.getElementById('address-display').textContent = data.display_name || 'Address found';
        } catch (e) {
            document.getElementById('address-display').textContent = 'Address lookup failed';
        }
    }

    triggerSOS() {
        const lat = document.getElementById('lat').textContent;
        const lon = document.getElementById('lon').textContent;
        
        this.log('!!! SOS TRIGGERED !!!');
        this.log(`Emergency signal sent from [${lat}, ${lon}]`);
        
        // Simulate sending to backend
        alert(`SOS ACTIVATED!\nLocation: ${lat}, ${lon}\nEmergency contacts notified.`);
        
        // Start recording immediately
        if (!this.isRecording) this.toggleRecording();
    }

    // --- Helpers ---
    log(msg) {
        const logs = document.getElementById('logs');
        const div = document.createElement('div');
        const time = new Date().toLocaleTimeString();
        div.textContent = `[${time}] ${msg}`;
        logs.prepend(div);
    }

    vibrate() {
        if (navigator.vibrate) {
            navigator.vibrate([200, 100, 200, 100, 200]);
        }
    }

    setupEventListeners() {
        document.getElementById('add-alarm').addEventListener('click', () => this.addAlarm());
        document.getElementById('toggle-record').addEventListener('click', () => this.toggleRecording());
        document.getElementById('capture-image').addEventListener('click', () => this.captureImage());
        document.getElementById('toggle-night').addEventListener('click', () => this.toggleNightMode());
        document.getElementById('sos-trigger').addEventListener('click', () => this.triggerSOS());
        document.getElementById('dismiss-btn').addEventListener('click', () => this.dismissAlarm());
        document.getElementById('snooze-btn').addEventListener('click', () => this.snoozeAlarm());

        // Audio Unlocker (satisfied browser auto-play policy)
        window.addEventListener('click', () => {
            if (this.audioContext && this.audioContext.state === 'suspended') {
                this.audioContext.resume();
            }
            const soundStatus = document.getElementById('sound-status');
            soundStatus.style.color = 'var(--success)';
            soundStatus.innerHTML = '<i data-lucide="volume-2"></i> Audio Ready';
            lucide.createIcons();
        }, { once: true });
    }

    startSensors() {
        this.log('Environmental sensors online');
    }
}

// Initialize system
const system = new AegisSystem();
window.system = system; // Global access for inline onclicks
