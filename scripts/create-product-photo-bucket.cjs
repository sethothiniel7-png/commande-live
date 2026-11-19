const { existsSync } = require('node:fs');
const { loadEnvFile } = require('node:process');
const { createClient } = require('@supabase/supabase-js');

// Memes fichiers d'environnement que le developpement local, sans afficher leurs valeurs.
for (const file of [
  '.env.development.local',
  '.env.local',
  '.env.development',
  '.env',
]) {
  if (existsSync(file)) loadEnvFile(file);
}

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secret = process.env.SUPABASE_SECRET_KEY;

  if (!url || !secret) {
    console.error('Configuration serveur incomplete. Aucune creation demandee.');
    process.exitCode = 1;
    return;
  }

  const supabase = createClient(url, secret, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { error } = await supabase.storage.createBucket('product-photos', {
    public: false,
  });

  if (error) {
    console.error('Creation non confirmee : le bucket existe peut-etre deja ou une erreur est survenue.');
    console.error('Ne relancez pas le script avant verification.');
    process.exitCode = 1;
    return;
  }

  console.log('Bucket product-photos cree en mode prive.');
}

main().catch(() => {
  console.error('Creation non confirmee. Ne relancez pas le script avant verification.');
  process.exitCode = 1;
});