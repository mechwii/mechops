# mechops-auth — proxy de connexion GitHub

Permet la connexion « façon `gh auth login` » (OAuth device flow) depuis le site statique.
Gratuit : Cloudflare Workers offre 100 000 requêtes par jour.

## Mise en place (environ 5 minutes)

1. **OAuth App GitHub** : GitHub → Settings → Developer settings → OAuth Apps → *New OAuth App*.
   - Homepage URL : `https://mechwii.github.io/mechops/`
   - Callback URL : `https://mechwii.github.io/mechops/connexion/` (non utilisé par le device flow, mais obligatoire)
   - Après création, coche **Enable Device Flow** et copie le **Client ID**.
2. Colle le Client ID dans `wrangler.toml` (`GITHUB_CLIENT_ID`).
3. Déploie :

   ```bash
   cd worker
   npx wrangler login      # ouvre le navigateur, compte Cloudflare gratuit
   npx wrangler deploy     # affiche l'URL du worker, ex. https://mechops-auth.<toi>.workers.dev
   ```

4. Dans le dépôt GitHub → Settings → Secrets and variables → Actions → **Variables**, ajoute
   `PUBLIC_AUTH_PROXY` = l'URL du worker. Le prochain déploiement active la connexion GitHub.

Tant que la variable n'est pas définie, la page de connexion propose la connexion par token et le mode invité.

## Sécurité

- Aucun secret côté worker : le device flow n'utilise que le client_id, qui est public.
- Le worker ne journalise ni ne stocke rien. Il relaie deux appels et applique une liste blanche d'origines (CORS).
- Le token obtenu (portée `gist read:user`) reste dans le navigateur de l'utilisateur.
