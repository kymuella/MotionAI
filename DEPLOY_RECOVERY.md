# Render recovery snapshot

MOTION_BOOTSTRAP_SNAPSHOT is an optional gzip/base64 StudentContext snapshot, kept only in the server environment. It initializes an absent database; an existing DB_PATH always wins. It is validated and decompression is bounded. Never commit snapshot values or local data.

This protects the existing planner through a free Render deployment. It is a point-in-time recovery copy, not continuous persistence: refresh it before another restart/deploy if new records must survive. Durable multi-user production storage still needs a persistent database/disk. The current recovery snapshot covers the single existing semester and contains no uploaded document bytes; back up all semesters/files before extending this approach.

The live clock is derived after restoration, so original historical event dates and study logs are retained. No publicly accessible restore/import endpoint was added.
