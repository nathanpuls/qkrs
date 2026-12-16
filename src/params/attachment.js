import { attachmentId } from '$lib/attachment.js';

export const match = param => attachmentId.test(param);
