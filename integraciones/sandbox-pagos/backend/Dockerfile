FROM node:24-bookworm-slim
WORKDIR /app
COPY package*.json ./
COPY vendor ./vendor
RUN npm install --no-audit --no-fund
COPY . .
RUN npm run build
CMD ["npm","start"]
