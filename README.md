# Pastel Pages
1. Create a Supabase project and run the latest `setup.sql` in the SQL Editor. If you already ran the previous version, run this updated script once to add the font and gallery preferences; it preserves existing memories.
2. In Supabase Authentication settings, enable anonymous sign-ins. Email sign-in is not used.
3. Deploy this folder to Vercel with `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` set. For local use, edit `config.js` and run `python3 -m http.server`.

Never use the service-role key. Supabase stores the memories and photos; anonymous sign-in avoids email, and a recovery code restores the same backup on another device. Codes are stored only as hashes, so a lost code cannot be shown again; Settings can issue a replacement while the backup is open. Add tags while saving or editing a photo by searching existing tags or creating one inline. The Tags page can search tags and open their matching memories. Settings includes a custom light/dark color palette, font choices, and gallery layouts. Memories show their description (when present) and date/time; older memories retain their saved date and use upload time for the time of day.
