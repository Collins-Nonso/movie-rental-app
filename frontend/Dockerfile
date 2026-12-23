FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY index.html vite.config.js ./
COPY public ./public
COPY src ./src
ENV VITE_API_BASE_URL=/api/v1 VITE_OPAY_SANDBOX_ENABLED=false VITE_OPAY_CHECKOUT_ORIGINS=
RUN npm run build

FROM nginx:stable-alpine
COPY nginx.staging.conf /etc/nginx/nginx.conf
COPY --from=build /app/dist /usr/share/nginx/html
USER nginx
EXPOSE 8080
ENTRYPOINT ["nginx"]
CMD ["-g","daemon off;"]
