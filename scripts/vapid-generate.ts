import webpush from "web-push";

const keys = webpush.generateVAPIDKeys();
console.log("Add to GitHub secrets (never commit values):");
console.log(`NBA_EDGE_VAPID_PUBLIC_KEY=${keys.publicKey}`);
console.log(`NBA_EDGE_VAPID_PRIVATE_KEY=${keys.privateKey}`);
console.log("Add to build env / .env.local for client:");
console.log(`VITE_VAPID_PUBLIC_KEY=${keys.publicKey}`);
console.log("Optional subject:");
console.log("NBA_EDGE_VAPID_SUBJECT=mailto:you@example.com");