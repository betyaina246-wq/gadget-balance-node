# Node 24 wajib: aplikasi memakai modul bawaan node:sqlite
FROM node:24-slim

WORKDIR /app

ENV NODE_ENV=production

# Tidak ada dependency eksternal, tetapi tetap disiapkan bila nanti bertambah
COPY package.json ./
RUN npm install --omit=dev

COPY . .

# Railway mengisi variabel PORT secara otomatis
EXPOSE 3000

CMD ["node", "server.js"]
