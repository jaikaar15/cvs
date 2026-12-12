# CVS working preferences

- Take initiative on improvements that make CVS a better VEX simulator; do not wait for the user to supply every feature idea. You can add anything that you think will make it more fun/realistic to use.
- Check the work before calling it finished. Reproduce reported problems, test the actual behavior, and repair failures rather than reporting an unverified implementation as complete. Don't only make code tests, also test with the actual app.
- For robot mechanics, compare the model with the build references. Keep rendered geometry, joint limits, and physics synchronized.
- Exercise mechanics in a complete match as well as isolated tests. Include realistic pickup positions, both field sides when relevant, and different frame rates for timed maneuvers.
- Inspect gameplay visually before releasing changes to motion or geometry. Check for collisions, clipping, missed scores, and unintended behavior.
- Before publishing an app update, run the relevant regression checks, TypeScript checks, and the release validation. Preserve the canonical released archive so Sparkle can generate small updates.
