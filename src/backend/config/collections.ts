import { Admins } from '@/backend/collections/admins'
import { Folders } from '@/backend/collections/folders'
import { Media } from '@/backend/collections/media'
import { Tags } from '@/backend/collections/tags'
import { Users } from '@/backend/collections/users'
import { academicCollections } from '@/backend/collections/academic'
import { operationCollections } from '@/backend/collections/operations'

/**
 * Single registration point for every Payload collection.
 * `src/payload.config.ts` stays a thin platform entry point.
 */
export const collections = [
  Admins,
  Users,
  ...academicCollections,
  ...operationCollections,
  Media,
  Folders,
  Tags,
]
