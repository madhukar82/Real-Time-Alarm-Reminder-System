const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const path = require('path');
require('dotenv').config();

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
    cors: {
        origin: "*",
        methods: ["GET", "POST"]
    }
});

const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, '../client')));

// Mock SOS endpoint
app.post('/api/sos', (req, res) => {
    const { location, timestamp, userId } = req.body;
    console.log(`[SOS ALERT] User ${userId} triggered SOS at ${location.lat}, ${location.lon}`);
    
    // Broadcast to all connected safety monitors
    io.emit('emergency_alert', {
        type: 'SOS',
        location,
        timestamp,
        userId
    });

    res.status(200).json({ status: 'success', message: 'Authorities notified' });
});

// Mock Temperature Alert endpoint
app.post('/api/sensor/alert', (req, res) => {
    const { sensorType, value } = req.body;
    console.log(`[SENSOR ALERT] ${sensorType} exceeded threshold: ${value}`);
    
    io.emit('sensor_alert', { sensorType, value });
    res.status(200).send('Alert received');
});

io.on('connection', (socket) => {
    console.log('A client connected:', socket.id);

    socket.on('sync_alarm', (data) => {
        // Sync alarm settings across devices
        socket.broadcast.emit('alarm_synced', data);
    });

    socket.on('disconnect', () => {
        console.log('Client disconnected');
    });
});

server.listen(PORT, () => {
    console.log(`Aegis Server running on http://localhost:${PORT}`);
});
