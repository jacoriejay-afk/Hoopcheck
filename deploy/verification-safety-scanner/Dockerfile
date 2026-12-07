# CANDIDATE - NOT APPROVED.
# Verification safety scanner image for the HoopCheck verification center
# worker. It provides the /app/screen-verification-video entrypoint the
# safety sandbox invokes (see lib/native2/verification-video-safety.mjs):
#   /app/screen-verification-video <sha256> <size>
# with the video bytes on stdin and exactly one JSON object on stdout.
#
# The base (ARG SAFETY_BASE, digest-pinned) must already contain Node >= 22
# and ffmpeg/ffprobe - the same candidate base as the validator. This image
# adds ClamAV (malware screening) with a freshclam signature snapshot baked
# in at build time, and the NSFWJS explicit-content model via npm
# (nsfwjs@4.4.0 + @tensorflow/tfjs-node@4.22.0, pinned by package-lock.json;
# the model files ship inside the nsfwjs package, so no model download is
# needed at build or run time).
#
# Build note: unlike the validator build, this build DOES need network
# (npm ci + freshclam). All fetched artifacts are pinned by version and
# recorded in the build log. The scanner runs with no network.
#
# The image is NOT approved by being built. Approval is an owner decision;
# production use additionally requires pushing the image to the project's
# private container registry and re-pinning by the registry digest.
ARG SAFETY_BASE
FROM ${SAFETY_BASE}
RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates clamav \
  && rm -rf /var/lib/apt/lists/* \
  && freshclam \
  && clamscan --version \
  && ffmpeg -version \
  && ffprobe -version
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund \
  && npm cache clean --force
COPY verification-video-safety-screen-cli.mjs /app/screen-verification-video
RUN chmod +x /app/screen-verification-video \
  && node --check /app/screen-verification-video
USER 65532:65532
ENTRYPOINT ["/app/screen-verification-video"]
