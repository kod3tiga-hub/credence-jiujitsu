FROM node:22-slim AS build
WORKDIR /app

# Library sistem yang dibutuhkan Chrome headless
RUN apt-get update && apt-get install -y --no-install-recommends \
    chromium fonts-liberation ca-certificates \
    && rm -rf /var/lib/apt/lists/*
ENV PUPPETEER_EXECUTABLE_PATH=/usr/bin/chromium

COPY package*.json ./
RUN npm install
COPY . .

ARG VITE_SUPABASE_PUBLISHABLE_KEY
ARG VITE_SUPABASE_URL
ARG VITE_TURNSTILE_SITE_KEY
ARG VITE_ONESIGNAL_APP_ID
ARG VITE_GOOGLE_CLIENT_ID
ARG VITE_SENTRY_DSN

# Tulis hanya variabel yang TIDAK kosong ke .env.local (menimpa .env)
RUN for v in VITE_SUPABASE_PUBLISHABLE_KEY VITE_SUPABASE_URL VITE_TURNSTILE_SITE_KEY VITE_ONESIGNAL_APP_ID VITE_GOOGLE_CLIENT_ID VITE_SENTRY_DSN; do \
      val="$(printenv "$v" || true)"; \
      if [ -n "$val" ]; then echo "$v=$val" >> .env.local; fi; \
    done

RUN npm run build

FROM nginx:alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80