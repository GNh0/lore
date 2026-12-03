#!/usr/bin/env bash
set -euo pipefail

TAG="${1:-latest}"
IMAGE="${REGISTRY_URL:?REGISTRY_URL is required}/lensdock:${TAG}"

docker build -t "${IMAGE}" .
docker push "${IMAGE}"
