/** Server replacement for `tags/store` (see vite.integration.config.mts). */
import { currentScope } from './requestScope';

export const getTagCatalog = () => currentScope().tagCatalog;
