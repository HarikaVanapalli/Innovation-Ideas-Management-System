# --- Stage 1: Build React Assets ---
FROM node:18-alpine AS build

WORKDIR /app

# Copy package requirements and install
COPY package.json ./
RUN npm install

# Copy all source files
COPY . .

# Compile optimized static bundles
RUN npm run build

# --- Stage 2: Serve via Nginx ---
FROM nginx:alpine

# Copy built assets into Nginx public directory
COPY --from=build /app/dist /usr/share/nginx/html

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
