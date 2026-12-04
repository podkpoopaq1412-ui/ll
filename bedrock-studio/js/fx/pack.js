// add-on identity for an effect project: its pack uuids, made once and kept so re-exports update the same pack
import { uuid4 } from "../util.js";
export function ensurePack(e) {
  if (!e.pack || !e.pack.rp) e.pack = { rp: uuid4(), rpm: uuid4(), bp: uuid4(), bpm: uuid4(), script: uuid4(), ver: 0 };
  return e;
}
