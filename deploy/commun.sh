# Partie commune à sauvegarder.sh et essayer-sauvegarde.sh, qui la chargent. Ne se lance pas seule.
# sh POSIX, sur un serveur Linux (flock, GNU date).

# Tout fichier créé n'est lisible que par son propriétaire.
umask 077

racine=$(CDPATH='' cd -- "$(dirname -- "$0")/.." && pwd -P)
dossier=${BACKUP_DIR:-/var/backups/rassemble}

dire() {
  printf '%s %s\n' "$(date '+%F %T')" "$*"
}

echouer() {
  dire "ÉCHEC : $*" >&2
  exit 1
}

# Lance une commande dans le conteneur de la base. L'utilisateur et le nom de la base
# viennent des variables du conteneur : le .env n'est ni lu ni affiché ici.
dans_db() {
  docker compose -f "$racine/docker-compose.prod.yml" exec -T db "$@"
}

# Refuse un deuxième lancement du même script. Le verrou (descripteur 9) disparaît avec le
# processus, même après un arrêt brutal.
verrouiller() {
  command -v flock >/dev/null || echouer "la commande flock est introuvable (paquet util-linux)."
  exec 9<"$1"
  flock -n 9 || echouer "ce script est déjà en cours."
}

# Vérifie que la base répond et que le dossier des sauvegardes est utilisable.
verifier_acces() {
  [ -d "$dossier" ] || echouer "le dossier $dossier n'existe pas (disque non monté ?). Pour le créer : install -d -m 700 \"$dossier\""
  dossier=$(CDPATH='' cd -- "$dossier" && pwd -P) || echouer "le dossier des sauvegardes n'est pas accessible."
  case "$dossier/" in
    "$racine"/*) echouer "le dossier des sauvegardes est dans le dépôt : en choisir un autre avec BACKUP_DIR." ;;
  esac
  dans_db sh -c 'pg_isready -q -U "$POSTGRES_USER" -d "$POSTGRES_DB"' </dev/null ||
    echouer "la base ne répond pas (conteneur db arrêté, ou Docker non accessible)."
}

# Affiche les sauvegardes du dossier, de la plus ancienne à la plus récente : la date du nom
# (heure UTC) suffit pour les trier. Un fichier d'un autre nom n'est jamais dans la liste.
lister_sauvegardes() {
  j='[0-9][0-9]'
  for fichier in "$dossier"/rassemble-$j$j-$j-${j}T$j$j${j}Z.dump; do
    if [ -f "$fichier" ] && [ ! -L "$fichier" ]; then
      printf '%s\n' "$fichier"
    fi
  done
}
