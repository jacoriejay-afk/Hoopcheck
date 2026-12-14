# CANDIDATE - NOT APPROVED.
# Proposed base image for the HoopCheck verification validator (and the
# verification safety scanner): Node.js 22 on Debian bookworm-slim, plus
# ffmpeg/ffprobe. The validator Dockerfile expects its base to already
# contain Node >= 22 AND ffmpeg/ffprobe; the upstream node image ships
# Node only, so this thin base adds the FFmpeg tools from Debian bookworm.
#
# Upstream (pinned, machine-read 2026-12-07):
#   docker.io/library/node:22-bookworm-slim@sha256:be979e5523c76fa4d5ca4ebd3099078f220aa47ec39c48ad5b5df9314debd6eb
#   (Node v22.23.5; no ffmpeg/ffprobe in the upstream image.)
#
# Build (local preparation only):
#   docker build -t hoopcheck/verification-validator-base:local-<uuid> deploy/verification-validator-base
# Record the built image config digest (docker image inspect --format '{{.Id}}')
# as the CANDIDATE base digest. Approval of this base is an owner decision;
# production use additionally requires pushing the image to the project's
# private container registry and re-pinning by the registry digest.
FROM docker.io/library/node:22-bookworm-slim@sha256:be979e5523c76fa4d5ca4ebd3099078f220aa47ec39c48ad5b5df9314debd6eb
RUN apt-get update \
  && apt-get install -y --no-install-recommends ffmpeg \
  && rm -rf /var/lib/apt/lists/* \
  && node --version \
  && ffmpeg -version \
  && ffprobe -version
