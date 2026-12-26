import assert from "node:assert/strict";
import test from "node:test";
import { fileLanguage } from "../src/lib/file-preview.ts";
import {
  contentByteSize,
  fileViewKind,
  inspectFile,
  PREVIEW_MAX_BYTES,
  resolvedImageMime,
} from "../src/lib/file-kind.ts";

test("file kind follows the MIME type before the extension", () => {
  assert.equal(fileViewKind("/a/report.bin", "text/csv"), "csv");
  assert.equal(fileViewKind("/a/report", "text/tab-separated-values"), "tsv");
  assert.equal(
    fileViewKind(
      "/a/x.dat",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "base64"
    ),
    "xlsx"
  );
  assert.equal(
    fileViewKind("/a/x.dat", "application/vnd.ms-excel", "base64"),
    "xlsx"
  );
  assert.equal(fileViewKind("/a/x.txt", "application/pdf", "base64"), "pdf");
  assert.equal(fileViewKind("/a/x.txt", "image/png", "base64"), "image");
  assert.equal(fileViewKind("/a/x", "application/json"), "json");
  assert.equal(fileViewKind("/a/x", "text/markdown"), "markdown");
  // SVG is never treated as a previewable raster image.
  assert.equal(fileViewKind("/a/x.svg", "image/svg+xml", "base64"), "binary");
});

test("file kind falls back to the extension, case-insensitively", () => {
  assert.equal(fileViewKind("/a/x.CSV"), "csv");
  assert.equal(fileViewKind("/a/x.tsv"), "tsv");
  assert.equal(fileViewKind("/a/x.xlsx", undefined, "base64"), "xlsx");
  assert.equal(fileViewKind("/a/x.xls", undefined, "base64"), "xlsx");
  assert.equal(fileViewKind("/a/x.xlsm", undefined, "base64"), "xlsx");
  assert.equal(fileViewKind("/a/x.pdf", undefined, "base64"), "pdf");
  assert.equal(fileViewKind("/a/x.md"), "markdown");
  assert.equal(fileViewKind("/a/x.json"), "json");
  assert.equal(fileViewKind("/a/x.png", undefined, "base64"), "image");
  assert.equal(fileViewKind("/a/x.JPEG", undefined, "base64"), "image");
});

test("unknown files are binary when base64 and text otherwise", () => {
  assert.equal(fileViewKind("/a/archive.zip", undefined, "base64"), "binary");
  assert.equal(
    fileViewKind("/a/archive", "application/octet-stream", "base64"),
    "binary"
  );
  assert.equal(fileViewKind("/a/notes.log"), "text");
  assert.equal(fileViewKind("/a/notes", undefined, "utf-8"), "text");
});

test("file names and MIME types never select inherited object properties", () => {
  for (const key of ["constructor", "__proto__"]) {
    const path = "/uploads/file." + key;
    assert.equal(fileViewKind(path, undefined, "base64"), "binary");
    assert.equal(fileViewKind("/note.txt", key), "text");
    assert.equal(resolvedImageMime(path, undefined, "base64"), null);
    assert.equal(fileLanguage(path), "text");
  }
});

test("content size accounts for base64 decoding", () => {
  assert.equal(contentByteSize("aGVsbG8=", "base64"), 5);
  assert.equal(contentByteSize("aGk=", "base64"), 2);
  assert.equal(contentByteSize("héllo", "utf-8"), 6);
  assert.equal(PREVIEW_MAX_BYTES, 10_000_000);
});

test("resolvedImageMime handles explicit MIME, Aspera octet-stream, chat uploads, and rejects non-base64 or SVG", () => {
  assert.equal(
    resolvedImageMime("/a/noext", "image/png", "base64"),
    "image/png"
  );
  assert.equal(
    resolvedImageMime(
      "/_artifacts/u/t/aspera/id/plot.png",
      "application/octet-stream",
      "base64"
    ),
    "image/png"
  );
  assert.equal(
    resolvedImageMime(
      "/_artifacts/u/t/uploads/id__shot.webp",
      undefined,
      "base64"
    ),
    "image/webp"
  );
  assert.equal(resolvedImageMime("/a/notes.png", undefined, "utf-8"), null);
  assert.equal(
    resolvedImageMime("/a/vector.png", "image/svg+xml", "base64"),
    null
  );
});

test("fileViewKind agrees with resolvedImageMime for UTF-8 files with image extensions", () => {
  assert.equal(fileViewKind("/a/notes.png", undefined, "utf-8"), "text");
  assert.equal(fileViewKind("/a/notes.png", "image/png", "utf-8"), "text");
  assert.equal(fileViewKind("/a/notes.png"), "image");
});

test("artifact previews and thumbnails use the same name and raster restrictions", () => {
  for (const filename of ["png", ".jpg", "folder.with.dots/.webp"]) {
    const item = inspectFile("/files/key", {
      filename,
      encoding: "base64",
      content: "YQ==",
    });
    assert.equal(item.kind, "binary");
    assert.equal(item.imageMime, null);
  }
  const raster = inspectFile("/files/id.bin", {
    filename: "chart.png",
    mime_type: "application/octet-stream",
    encoding: "base64",
  });
  assert.equal(raster.imageMime, "image/png");
  assert.equal(raster.kind, "image");
  for (const mime of ["image/svg+xml", "text/plain", "application/zip"]) {
    const other = inspectFile("/files/id.png", {
      mime_type: mime,
      encoding: "base64",
    });
    assert.equal(other.imageMime, null);
    assert.equal(other.kind, "binary");
  }
  assert.equal(
    inspectFile("/files/id.png", { encoding: "base64", filename: "trace.zip" })
      .kind,
    "binary"
  );
  assert.equal(inspectFile("/files/chart.png", undefined).kind, "image");
});
