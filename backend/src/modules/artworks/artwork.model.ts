export type ArtworkCategory =
  | 'Space Marines'
  | 'Chaos'
  | 'Xénos'
  | 'Imperium'
  | 'Personnages'
  | 'Véhicules';

export interface Artwork {
  id: string;
  title: string;
  artist: string;                  // L146 : nommé par la source de l'image, sinon « Games Workshop »
  image: string;                   // L146 : URL de l'image vérifiée (seed) ; nom de fichier pour la collection perso
  category: ArtworkCategory;
  faction?: string;                // 'space-marines', 'chaos-space-marines', ...
  likes?: number;                  // affiché sur la card
  colors?: string[];               // palette dominante (hex) pour filtre couleur
  collectionId?: string;           // ref Collection
  bookmarked?: boolean;            // état UI
  source?: string;                 // L146 : page du wiki (ou de Lexicanum) qui montre l'image, légende nommant le sujet
  sourceFichier?: string;          // L146 : page du fichier de l'image sur le même wiki
  wikiQuery?: string;
}

export interface ArtworkCollection {
  id: string;
  name: string;
  description?: string;
  count: number;                   // nb d'œuvres
}

export interface ArtworkArtist {
  id: string;
  name: string;
  artworkCount: number;
  avatar?: string;
}
