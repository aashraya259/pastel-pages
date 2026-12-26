# Pastel Pages
1. Create a Supabase project and run `setup.sql` in the SQL Editor.
2. In Authentication, enable Email sign-in and set your site URL.
3. Deploy this folder to Vercel with `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` set. For local use, edit `config.js` and run `python3 -m http.server`.

Never use the service-role key. Recovery codes are stored only as hashes, so a lost code cannot be shown again; Settings can issue a new one while you are signed in.
