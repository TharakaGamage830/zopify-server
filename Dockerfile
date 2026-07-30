# Stage 1: Install dependencies
FROM node:20-alpine AS deps
RUN apk add --no-cache libc6-compat openssl
WORKDIR /app
COPY package*.json ./
COPY prisma ./prisma/
RUN npm ci
RUN npx prisma generate

# Stage 2: Build application
FROM node:20-alpine AS builder
RUN apk add --no-cache openssl
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

# Stage 3: Production runner
FROM node:20-alpine AS runner
RUN apk add --no-cache openssl
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3000

RUN addgroup --system --gid 1001 nestjs
RUN adduser --system --uid 1001 nestapp

# Copy compiled output and dependencies
COPY --from=builder --chown=nestapp:nestjs /app/dist ./dist
COPY --from=builder --chown=nestapp:nestjs /app/node_modules ./node_modules
COPY --from=builder --chown=nestapp:nestjs /app/package.json ./package.json
COPY --from=builder --chown=nestapp:nestjs /app/prisma ./prisma

# Create uploads directory
RUN mkdir -p uploads && chown nestapp:nestjs uploads

USER nestapp

EXPOSE 3000

CMD ["node", "dist/src/main.js"]
