import { validateVerificationVideo } from "./verification-video-validation.mjs";

const [type, sizeText, ...extra] = process.argv.slice(2);
const size = Number(sizeText);
const max = 50 * 1024 * 1024;
try {
  if (extra.length || !["video/mp4", "video/quicktime"].includes(type) ||
      !/^[1-9][0-9]*$/.test(sizeText ?? "") || !Number.isSafeInteger(size) || size > max) throw Error();
  let total = 0;
  const chunks = [];
  for await (const chunk of process.stdin) {
    total += chunk.length;
    if (total > size) throw Error();
    chunks.push(chunk);
  }
  if (total !== size) throw Error();
  const result = validateVerificationVideo(Buffer.concat(chunks, total), type, size);
  process.stdout.write(JSON.stringify(result) + "\n");
} catch {
  // Never log private media, filenames or parser diagnostics.
  process.stderr.write("Verification validation unavailable\n");
  process.exitCode = 1;
}
