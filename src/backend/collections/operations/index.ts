export { Audit } from './audit'
export { Automations } from './automations'
export { EventRegistrations } from './event-registrations'
export { Events } from './events'
export { Notifications } from './notifications'

import { Audit } from './audit'
import { Automations } from './automations'
import { EventRegistrations } from './event-registrations'
import { Events } from './events'
import { Notifications } from './notifications'

export const operationCollections = [Events, EventRegistrations, Notifications, Automations, Audit]
