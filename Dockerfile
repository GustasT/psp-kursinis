FROM node:24-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY src ./src
CMD ["sh", "-c", "npm run db:setup && exec node --import tsx src/server.ts"]
