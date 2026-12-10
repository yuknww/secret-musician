# Stage 1: Build static Go binary (CGO_ENABLED=0)
FROM golang:1.26-bookworm AS builder
WORKDIR /src
ENV GOTOOLCHAIN=local GOMAXPROCS=2

COPY go.mod go.sum* ./
RUN go mod download

COPY . ./
RUN CGO_ENABLED=0 GOOS=linux go build -trimpath -ldflags="-s -w" -o /out/server ./cmd/server

# Stage 2: Minimal Ubuntu 24.04 runtime with libvips + AV1 encoder for AVIF conversion
FROM ubuntu:24.04
RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates \
    tzdata \
    libvips-tools \
    libheif-plugin-aomenc \
    libheif-plugin-libde265 \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
RUN mkdir -p /app/data/media
COPY --from=builder /out/server /app/server

EXPOSE 8080
ENTRYPOINT ["/app/server"]
