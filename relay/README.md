# Αναμετάδοση

Όταν το Wi-Fi δεν αφήνει δύο κινητά να μιλήσουν απευθείας, τα μηνύματα του αγώνα περνούν από εδώ. Η εικόνα της κάμερας δεν περνά ποτέ, και τίποτα δεν αποθηκεύεται.

Τρέχει στο δωρεάν πλάνο του Cloudflare Workers.

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/gfarma/camera-shooter/tree/main/relay)

Η διεύθυνση που βγαίνει μπαίνει στο `RELAY` του `js/relay.js` και στο `connect-src` του `index.html`, ως `wss://`.
