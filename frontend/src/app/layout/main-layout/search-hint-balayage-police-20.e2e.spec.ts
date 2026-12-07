// @vitest-environment node
// L260 — une configuration du balayage de la barre (search-hint-balayage.ts) par fichier : partageable entre jobs de CI.
import { balayerLaBarre } from './search-hint-balayage';

await balayerLaBarre('police-20');
