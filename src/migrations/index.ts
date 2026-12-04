import * as migration_20261204_195712_initial_supabase from './20261204_195712_initial_supabase';
import * as migration_20261204_200047_media_storage from './20261204_200047_media_storage';

export const migrations = [
  {
    up: migration_20261204_195712_initial_supabase.up,
    down: migration_20261204_195712_initial_supabase.down,
    name: '20261204_195712_initial_supabase',
  },
  {
    up: migration_20261204_200047_media_storage.up,
    down: migration_20261204_200047_media_storage.down,
    name: '20261204_200047_media_storage'
  },
];
