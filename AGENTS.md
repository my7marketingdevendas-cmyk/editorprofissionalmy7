<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `get_connector_setup_url` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## MY7 Editor architecture

- Keep FFmpeg WebAssembly behind dynamic imports in `ffmpeg-engine.ts`; it is browser-only and jobs run sequentially to cap memory.
- The supplied pneu overlay and its generated matte must remain paired; never replace brand animations with generated or generic graphics.
- `timeline.ts` is the single timing source for preview and export, using the measured reference speech profile and DTW rather than fixed output times alone.
- Only plaquinha videos use the server transcription function; pneu analysis stays local to avoid unnecessary AI cost.
- Preserve plaquinha transcripts even without a recognized location; missing state or timestamps require confirmation, and preview/export use the same location interval.
- Browser object URLs and FFmpeg filesystem entries must be released when videos are replaced, removed or re-rendered.
- Read source metadata through FFmpeg's zero-frame log probe; the single-thread core's FFprobe path is unreliable in the target browser.
- Use only the supplied CapCut recording for the music bed, beginning at its measured 4.145-second music entrance; keep the reference-derived voice/music gains and final limiter.
