// Builds a tile's vertex arrays off the main thread, so a district arriving while the map pans never
// costs a frame. The arrays come back transferred, not copied.
import { buildMesh } from "./build";
import type { FootTile } from "../../footfall/data";

self.onmessage = (e: MessageEvent<{ id: string; tile: FootTile }>) => {
  const mesh = buildMesh(e.data.tile);
  const transfer = [mesh.floats.buffer, mesh.levels.buffer, mesh.bits.buffer, mesh.hl.buffer, mesh.index.buffer, mesh.vfirst.buffer];
  (self as unknown as Worker).postMessage({ id: e.data.id, mesh }, transfer);
};
