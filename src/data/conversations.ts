import type { ConversationData } from "../components/marketplace/Conversation";

export function createCodes() {
  const codes = crypto.getRandomValues(new Uint32Array(2));
  const pickupCode = String(1000 + (codes[0] % 9000));
  let deliveryCode = String(1000 + (codes[1] % 9000));
  if (deliveryCode === pickupCode)
    deliveryCode = String(1000 + ((Number(deliveryCode) - 999) % 9000));
  return { pickupCode, deliveryCode };
}

export const initialConversations: ConversationData[] = [];
