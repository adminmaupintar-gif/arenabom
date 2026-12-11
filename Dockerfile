# Dockerfile untuk Arena Lempar Senjata Edukasi 3D (Colyseus + Express Server)
FROM node:22-alpine

WORKDIR /app

# Salin dependencies
COPY package*.json ./
RUN npm install

# Salin kode sumber
COPY . .

# Build frontend untuk production jika diperlukan
RUN npm run build

# Port default
EXPOSE 3000

ENV NODE_ENV=production
ENV PORT=3000

# Jalankan server
CMD ["npm", "start"]
