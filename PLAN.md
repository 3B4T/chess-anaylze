# Chess Analyze implementation plan

- [x] Parse standard PGN files and pasted text, support multiple games and custom starting FENs, and validate the main line.
- [x] Run Stockfish locally in a browser worker. Evaluate the engine's best move and the played move at the same depth from the same position. Compute ratings and per-side accuracy from estimated win probability loss.
- [x] Build a browser interface for import, game selection, analysis progress, move-by-move replay and result inspection.
- [x] Verify parsing, scoring, engine behavior, production build and import-to-analysis flow. Document the grading rules and startup commands.
