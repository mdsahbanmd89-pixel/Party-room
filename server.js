const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });

// सिर्फ आपका यूज़र आईडी, इसे अपने आईडी से बदलें
const ADMIN_ID = 'SAHBAN_ADMIN_ID';
const START_COINS = 500;
const ROOM_COST = 200;
const MAX_SEATS = 30;

const users = {};   // userId -> { name, coins }
const rooms = {};   // roomId -> { name, ownerId, seats, muted, banned }

function getUser(id, name) {
  if (!users[id]) users[id] = { name, coins: START_COINS };
  return users[id];
}

io.on('connection', (socket) => {
  let me = null;

  socket.on('login', ({ userId, name }) => {
    me = userId;
    const u = getUser(userId, name);
    socket.emit('loggedIn', { coins: u.coins, isAdmin: userId === ADMIN_ID });
  });

  socket.on('createRoom', ({ name }) => {
    const u = users[me];
    if (!u || u.coins < ROOM_COST) return socket.emit('errorMsg', 'सिक्के कम हैं');
    u.coins -= ROOM_COST;
    const roomId = 'r' + Date.now();
    rooms[roomId] = { name, ownerId: me, seats: {}, muted: {}, banned: {} };
    socket.emit('roomCreated', { roomId, coins: u.coins });
  });

  socket.on('joinRoom', ({ roomId }) => {
    const r = rooms[roomId];
    if (!r) return socket.emit('errorMsg', 'रूम नहीं मिला');
    if (r.banned[me]) return socket.emit('errorMsg', 'आप बैन हैं');
    if (Object.keys(r.seats).length >= MAX_SEATS) return socket.emit('errorMsg', 'रूम भरा है');
    socket.join(roomId);
    r.seats[me] = users[me].name;
    io.to(roomId).emit('seats', r.seats);
  });

  socket.on('chat', ({ roomId, text }) => {
    const r = rooms[roomId];
    if (!r || r.muted[me]) return;
    io.to(roomId).emit('chat', { from: users[me].name, text });
  });

  // रूम का मालिक सिर्फ अपने रूम में म्यूट कर सकता है
  socket.on('muteUser', ({ roomId, target }) => {
    const r = rooms[roomId];
    if (!r) return;
    if (me !== r.ownerId && me !== ADMIN_ID) return;
    r.muted[target] = true;
    io.to(roomId).emit('muted', target);
  });

  // एडमिन के काम, हर बार सर्वर पर पहचान चेक होती है
  socket.on('adminGiveCoins', ({ target, amount }) => {
    if (me !== ADMIN_ID) return;
    if (users[target]) users[target].coins += amount;
  });

  socket.on('adminUnlimited', () => {
    if (me !== ADMIN_ID) return;
    users[me].coins = 999999999;
    socket.emit('coins', users[me].coins);
  });

  socket.on('adminCloseRoom', ({ roomId }) => {
    if (me !== ADMIN_ID) return;
    io.to(roomId).emit('roomClosed');
    delete rooms[roomId];
  });

  socket.on('adminBan', ({ roomId, target }) => {
    if (me !== ADMIN_ID) return;
    const r = rooms[roomId];
    if (r) r.banned[target] = true;
  });
});

server.listen(3000, () => console.log('सर्वर चालू, पोर्ट 3000'));
