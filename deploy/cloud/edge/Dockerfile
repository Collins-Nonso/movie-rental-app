# Rebuild standard Caddy (no extra plugins) against patched Go and modules.
FROM golang:1.27.5-alpine3.25 AS build
WORKDIR /src
ENV CGO_ENABLED=0 GOTOOLCHAIN=local
COPY main.go ./
RUN set -eux; \
    go mod init movie-shop-edge; \
    go get github.com/caddyserver/caddy/v2@v2.11.9 \
        github.com/klauspost/compress@v1.20.2 \
        golang.org/x/net@v0.64.0; \
    go mod tidy; \
    go mod verify; \
    go build -trimpath -ldflags="-s -w" -o /out/caddy .; \
    go version -m /out/caddy; \
    /out/caddy version

# The Go toolchain is not deployed. Keep TLS certificate stores and Caddy paths.
FROM alpine:3.25
RUN apk upgrade --no-cache \
    && apk add --no-cache ca-certificates tzdata \
    && mkdir -p /etc/caddy /data/caddy /config/caddy
COPY --from=build /out/caddy /usr/bin/caddy
ENV XDG_CONFIG_HOME=/config XDG_DATA_HOME=/data
EXPOSE 80 443
CMD ["caddy","run","--config","/etc/caddy/Caddyfile","--adapter","caddyfile"]
