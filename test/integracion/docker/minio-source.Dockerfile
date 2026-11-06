# Rebuild the pinned upstream release: legacy registries/downloads return 401/410.
FROM golang:1.24-alpine AS server-build
RUN apk add --no-cache git ca-certificates
WORKDIR /src
RUN git clone --depth 1 --branch RELEASE.2025-04-22T22-12-26Z https://github.com/minio/minio.git . \
    && test "$(git rev-parse HEAD)" = "0d7408fc9969caf07de6a8c3a84f9fbb10a6739e"
RUN CGO_ENABLED=0 go build -p 2 -trimpath -o /out/minio .

FROM golang:1.24-alpine AS client-build
RUN apk add --no-cache git ca-certificates
WORKDIR /src
RUN git clone --depth 1 --branch RELEASE.2025-04-16T18-13-26Z https://github.com/minio/mc.git .
RUN CGO_ENABLED=0 go build -p 2 -trimpath -o /out/mc .

FROM alpine:3.21 AS server
RUN apk add --no-cache ca-certificates
COPY --from=server-build /out/minio /usr/local/bin/minio
EXPOSE 9000 9001
ENTRYPOINT ["minio"]

FROM alpine:3.21 AS client
RUN apk add --no-cache ca-certificates
COPY --from=client-build /out/mc /usr/local/bin/mc
ENTRYPOINT ["mc"]
