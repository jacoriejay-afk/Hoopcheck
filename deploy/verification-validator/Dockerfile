# Review-only packaging. Use a locally present, independently approved,
# digest-pinned Linux runtime base containing patched Node 22+ and FFmpeg.
# The build context contains only this file and the two validator modules.
ARG VALIDATOR_BASE
FROM ${VALIDATOR_BASE}
WORKDIR /app
COPY --chown=65532:65532 verification-video-validation.mjs verification-video-validation-cli.mjs /app/lib/native2/
USER 65532:65532
RUN ["node","-e","if(Number(process.versions.node.split('.')[0])<22)process.exit(1)"]
RUN ["ffmpeg","-version"]
RUN ["ffprobe","-version"]
ENTRYPOINT ["node","/app/lib/native2/verification-video-validation-cli.mjs"]
