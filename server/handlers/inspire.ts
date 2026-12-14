import { z } from "zod";
import { api } from "../lib/http.js";
import { parseDataUrl } from "../lib/claude.js";
import { RestyleInput, restyle } from "../lib/restyle.js";

const Body = RestyleInput.extend({ image: z.string().max(4_000_000) });

/** Nachstylen eines hochgeladenen Inspirationsbilds (etwa ein Pin oder Screenshot). Gespeichert wird hier nichts. */
export default api(
  (raw) => Body.parse(raw),
  async ({ body }) => restyle(parseDataUrl(body.image), body),
);
