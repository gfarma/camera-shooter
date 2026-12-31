// Ελληνικά ή αγγλικά. Στον κώδικα γράφεις ελληνικά με L`...`, και εδώ είναι η αγγλική τους μορφή.
// Το test/lang.test.mjs κοκκινίζει αν λείπει μετάφραση.
let chosen = 'el';
try { if (localStorage.lang === 'en') chosen = 'en'; } catch { /* ιδιωτική περιήγηση, worker ή node */ }
export const lang = chosen, english = lang === 'en';
export const dec = english ? '.' : ','; // υποδιαστολή

// L`Γύρος ${3}` ή L('Γύρος {0}', 3)
export function L(text, ...args) {
  const key = Array.isArray(text) ? text.reduce((s, p, i) => `${s}{${i - 1}}${p}`) : String(text);
  return ((english && Object.hasOwn(EN, key) && EN[key]) || key).replace(/\{(\d)\}/g, (_, i) => args[i]);
}

export function setLang(to) { try { localStorage.lang = to; } catch { return; } location.reload(); }

// Μεταφράζει ό,τι είναι γραμμένο μέσα στη σελίδα.
export function translatePage() {
  document.documentElement.lang = lang;
  if (!english) return;
  const put = (s) => { const k = s.trim().replace(/\s+/g, ' '); return EN[k] ? s.replace(/^(\s*)[^]*?(\s*)$/, (_, a, b) => a + EN[k] + b) : s; };
  const walk = document.createTreeWalker(document.documentElement, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) { const n = walk.currentNode; if (!/^(SCRIPT|STYLE)$/.test(n.parentNode.nodeName)) { const t = put(n.data); if (t !== n.data) n.data = t; } }
  for (const el of document.querySelectorAll('[placeholder], [aria-label], [content]')) for (const a of ['placeholder', 'aria-label', 'content']) if (el.hasAttribute(a)) el.setAttribute(a, put(el.getAttribute(a)));
}

export const EN = {
  // Αρχική
  'Laser tag με την κάμερα του κινητού, για 2 έως 6 παίκτες στον ίδιο χώρο.': 'Laser tag with your phone camera, for 2 to 6 players in the same place.',
  'Laser tag με την κάμερα του κινητού. 2 έως 6 παίκτες, στον ίδιο χώρο.': 'Laser tag with your phone camera. 2 to 6 players, in the same place.',
  'Το όνομά σου': 'Your name', 'Φτιάξε παιχνίδι': 'Create game', 'Παίρνεις κωδικό και καλείς τους άλλους': 'Get a code and invite the others', 'Μπες σε παιχνίδι': 'Join game', 'Έχεις τον κωδικό από κάποιον άλλο': 'Someone gave you a code', 'Φτιάξε το': 'Create', 'Εντάξει': 'OK', 'Άλλαξε το όνομά σου': 'Change your name', 'Ο κωδικός έχει 5 γράμματα ή αριθμούς.': 'The code has 5 letters or numbers.',
  'Τον βλέπει όποιος έφτιαξε το παιχνίδι. Μπορείς και να σκανάρεις το QR του με την κάμερα του κινητού.': 'It is on the screen of whoever created the game. You can also scan their QR with your phone camera.', 'Παίξτε σε ασφαλή χώρο και κοιτάτε γύρω σας.': 'Play somewhere safe and watch your surroundings.',
  'Κωδικός': 'Code', 'Κωδικός δωματίου': 'Room code', 'Μπες': 'Join',
  'Προπόνηση': 'Training', 'Μόνος σου με εχθρούς': 'Solo against enemies',
  'Στατιστικά': 'Stats', "Βάλ' το στην οθόνη": 'Add to home screen', 'Εκφωνητής': 'Announcer', 'Λειτουργία δοκιμής': 'Test mode',
  'Στο Safari πάτα το κουμπί κοινοποίησης και μετά «Προσθήκη στην οθόνη Αφετηρίας». Θα ανοίγει σαν εφαρμογή, σε όλη την οθόνη.': 'In Safari, tap the share button and then "Add to Home Screen". It will open like an app, in full screen.',
  'Κράτα το κινητό όπως θες, όρθιο ή στο πλάι. Στο πλάι βλέπεις πιο πολύ δεξιά και αριστερά.': 'Hold your phone any way you like, upright or sideways. Sideways you see more to the left and right.',
  'Φορέστε μπλούζες που ξεχωρίζουν μεταξύ τους. Πιάνει και μαύρες, άσπρες ή με στάμπα, αλλά όχι δύο ίδιες.': 'Wear shirts that look different from each other. Black, white or printed shirts all work, but not two of the same.',
  'Παίξτε σε ασφαλή χώρο, μακριά από δρόμους και σκάλες. Κοιτάτε και γύρω σας, όχι μόνο την οθόνη.': 'Play somewhere safe, away from roads and stairs. Watch your surroundings, not just the screen.',
  'Η εικόνα της κάμερας δεν φεύγει από το κινητό σου.': 'The camera image never leaves your phone.',
  'Μοντέλα όπλων με άδεια': 'Weapon models licensed under', 'όπλα και χέρια σε 3D': '3D weapons and hands',
  'του DJMaesen,': 'by DJMaesen,', 'του AlexFinsher,': 'by AlexFinsher,', 'του Hung Do,': 'by Hung Do,', 'του tris.blend,': 'by tris.blend,', 'του FJH,': 'by FJH,', 'του yanix,': 'by yanix,', 'του Michael Karel.': 'by Michael Karel.',
  'Γράψε πρώτα το όνομά σου.': 'Enter your name first.', 'Σύνδεση…': 'Connecting…',
  'Εδώ δεν ανοίγει η κάμερα. Άνοιξε το link στο Safari ή στο Chrome, όχι μέσα από Messenger, Viber ή Instagram.': 'The camera cannot open here. Open the link in Safari or Chrome, not inside Messenger, Viber or Instagram.',
  'Χρειάζεται άδεια για την κάμερα. Δώσε την από τις ρυθμίσεις του browser για αυτή τη σελίδα και δοκίμασε ξανά.': 'Camera permission is needed. Allow it in your browser settings for this page and try again.',
  'Δεν βρέθηκε κάμερα σε αυτή τη συσκευή.': 'No camera was found on this device.',
  'Κάποια άλλη εφαρμογή χρησιμοποιεί την κάμερα. Κλείσε την και δοκίμασε ξανά.': 'Another app is using the camera. Close it and try again.',
  'Δεν υπάρχει δωμάτιο με αυτόν τον κωδικό. Έλεγξε τον, κάντε και οι δύο ανανέωση στη σελίδα και δοκίμασε ξανά.': 'There is no room with this code. Check it, refresh the page on both phones and try again.',
  'Το δωμάτιο έχει ήδη 6 παίκτες.': 'The room already has 6 players.', 'Μοιάζουν πολύ οι μπλούζες: {0} και {1}. Καλύτερα να αλλάξει ο ένας.': 'These shirts look very alike: {0} and {1}. Better if one of them changes.',
  'Το παιχνίδι έχει ξεκινήσει. Μπες μόλις τελειώσει ο γύρος.': 'The game has started. Join when the match ends.',
  'Δεν ήρθε απάντηση από το κινητό που έφτιαξε το δωμάτιο. Κάντε και οι δύο ανανέωση, φτιάξτε καινούργιο δωμάτιο και δοκίμασε ξανά.': 'No answer came from the phone that made the room. Refresh the page on both phones, make a new room and try again.',
  'Κάποιος προσπαθεί να μπει, αλλά δεν τα καταφέρνει ({0})': 'Someone is trying to join but cannot get in ({0})',
  'Το κινητό που έφτιαξε το δωμάτιο βγήκε από το παιχνίδι. Μόλις το ανοίξει ξανά, μπαίνεις μόνος σου.': 'The phone that made the room left the game. You will join by yourself as soon as it is opened again.', 'Άκυρο': 'Cancel',
  'Όσο είσαι σε άλλη εφαρμογή δεν μπορεί να μπει κανείς. Κράτα ανοιχτό το παιχνίδι μέχρι να μπουν όλοι.': 'Nobody can join while you are in another app. Keep the game open until everyone is in.',
  'Κράτα ανοιχτό το παιχνίδι μέχρι να μπουν όλοι.': 'Keep the game open until everyone is in.',
  'Αργεί να απαντήσει το άλλο κινητό. Δοκιμάζω ξανά…': 'The other phone is slow to answer. Trying again…',
  'Τα κινητά βρέθηκαν, αλλά το δίκτυο δεν τα αφήνει να μιλήσουν μεταξύ τους. Κλείστε το VPN, μην είστε σε Wi-Fi για επισκέπτες, ή ανοίξτε hotspot από ένα κινητό.': 'The phones were found, but the network does not let them talk to each other. Turn off any VPN, do not use a guest Wi-Fi, or open a hotspot on one phone.',
  'Δεν άνοιξε η κάμερα. Κλείσε τις άλλες εφαρμογές και δοκίμασε ξανά.': 'The camera did not open. Close other apps and try again.',
  'Δεν έγινε σύνδεση. Έλεγξε το internet και δοκίμασε ξανά.': 'Could not connect. Check your internet and try again.',
  'Γύρνα στο παιχνίδι': 'Return to the game', 'Το παιχνίδι συνεχίζει από το δικό σου κινητό': 'The game continues from your phone',
  'Χάθηκε η σύνδεση. Προσπαθώ ξανά…': 'Connection lost. Trying again…',

  'Οδηγίες': 'How to play', 'Ρυθμίσεις': 'Settings', 'Κρατά τις χαμένες βολές, για να δεις τι πήγε στραβά.': 'Keeps your missed shots, so you can see what went wrong.',
  'Ένας πατά «Φτιάξε παιχνίδι» και διαλέγει τι θα παίξετε. Οι άλλοι μπαίνουν με το QR ή τον κωδικό.': 'One player taps "Create game" and picks what you will play. The others join with the QR or the code.',

  // Έξοδος
  'Φύγε από το δωμάτιο': 'Leave the room', 'Το δωμάτιο έκλεισε.': 'The room was closed.', 'Κλείνει το δωμάτιο;': 'Close the room?', 'Το έφτιαξες εσύ, οπότε θα βγουν και οι άλλοι.': 'You made it, so everyone else will leave too.', 'Μείνε': 'Stay', 'Κλείσε το': 'Close it',
  'Τέλος του αγώνα;': 'End the match?', 'Σταματά για όλους και γυρνάτε στο δωμάτιο. Αυτό το σκορ δεν μετράει.': 'It stops for everyone and you all go back to the room. This score will not count.', 'Πίσω στο δωμάτιο': 'Back to the room',
  'Φεύγεις από τον αγώνα;': 'Leave the match?', 'Οι άλλοι συνεχίζουν. Ξαναμπαίνεις με τον ίδιο κωδικό.': 'The others keep playing. You can come back with the same code.', 'Ο αγώνας σταματά και αυτό το σκορ δεν μετράει.': 'The match stops and this score will not count.', 'Συνέχισε': 'Keep playing', 'Φύγε': 'Leave',
  'Έφυγε: {0}': '{0} left', 'Σταμάτησε ο αγώνας, έφυγε: {0}': 'The match stopped, {0} left', 'Ο αγώνας σταμάτησε': 'The match was stopped', 'Ελεύθερες θέσεις: {0}': 'Open slots: {0}',

  // Στατιστικά
  'Έτοιμος!': 'Ready!', 'Κούπες': 'Cups', 'Αγώνες': 'Matches', 'Νίκες': 'Wins', 'Θάνατοι': 'Deaths', 'Ευστοχία': 'Accuracy', 'Kills στη σειρά': 'Kill streak', 'Αγαπημένο όπλο': 'Favourite weapon',
  'Πιο γρήγορη μονομαχία': 'Fastest duel', 'Ρεκόρ στην προπόνηση': 'Training record', 'Κρατιούνται μόνο σε αυτό το κινητό.': 'Kept only on this phone.', 'Πίσω': 'Back',

  // Δωμάτιο
  'Στείλε το link': 'Send the link', 'Παιχνίδι': 'Game', 'Τρόπος παιχνιδιού': 'Game mode', 'Σταθμοί QR στους τοίχους': 'QR stations on the walls', 'Τύπωσέ τους': 'Print them', 'Τι θα παίξουμε;': 'What shall we play?', 'Έξτρα αντίπαλοι': 'Extra opponents', 'Κανένας': 'None', 'Όλοι': 'All', 'Παίζετε μόνο μεταξύ σας.': 'You only play against each other.', 'Τους ελέγχει ο υπολογιστής. Κάθε τόσο έρχεται ένα από τα είδη που διάλεξες.': 'The computer controls them. Every so often, one of the kinds you picked shows up.', 'Στη μονομαχία παίζετε μόνοι σας, χωρίς έξτρα αντιπάλους.': 'A duel is just between you, with no extra opponents.', 'Παίκτες': 'Players', 'Ξεκίνα': 'Start',
  'Έλα να παίξουμε. Κωδικός: {0}': "Let's play. Code: {0}", 'Το link αντιγράφηκε': 'Link copied', 'κούπα': 'cup', 'κούπες': 'cups', 'εσύ': 'you', '{0} (εσύ)': '{0} (you)',
  'Η αναγνώριση δεν φόρτωσε': 'Recognition did not load', 'Φορτώνει {0}%': 'Loading {0}%', 'Φορτώνει…': 'Loading…', 'Θέλει σκανάρισμα': 'Needs a scan', 'Έτοιμος, {0}': 'Ready, {0}', 'Α': 'A', 'Β': 'B', 'Αλλαγή ομάδας: {0}': 'Switch team: {0}', 'Ξανά': 'Again', 'Σκάναρε': 'Scan',
  'Βραδιά, αγώνας {0} από {1}: {2}': 'Game night, match {0} of {1}: {2}', 'Σε {0} αγώνες, όποιος μαζέψει τους περισσότερους βαθμούς παίρνει την κούπα.': 'Over {0} matches, whoever collects the most points wins the cup.',
  'Η αναγνώριση δεν φόρτωσε. Κάνε ανανέωση στη σελίδα και ξαναμπές.': 'Recognition did not load. Refresh the page and join again.',
  'Χρειάζεται ένας ακόμα παίκτης.': 'One more player is needed.', 'Χρειάζονται {0} ακόμα παίκτες.': '{0} more players are needed.', 'Σκανάρετε ο ένας τη μπλούζα του άλλου.': "Scan each other's shirts.", 'Περιμένουμε να φορτώσουν όλοι.': 'Waiting for everyone to load.', 'Χρειάζεται τουλάχιστον ένας σε κάθε ομάδα.': 'Each team needs at least one player.',
  'Όλοι έτοιμοι.': 'Everyone is ready.', 'Όλοι έτοιμοι. Ξεκινά όποιος έφτιαξε το δωμάτιο.': 'Everyone is ready. Whoever made the room starts the match.', 'Παίκτης': 'Player',

  // Τρόποι παιχνιδιού
  'Όλοι εναντίον όλων': 'Free for all', 'Τα περισσότερα kills σε 5 λεπτά.': 'Most kills in 5 minutes.',
  'Μονομαχία': 'Duel', 'Κινητά κάτω. Στο σήμα σηκώνεις και ρίχνεις. Όποιος βιαστεί, χάνει. Νικά όποιος φτάσει τις 5.': 'Phones down. On the signal, raise and shoot. Shoot too early and you lose. First to 5 wins.',
  'Ομάδες': 'Teams', 'Κοινό σκορ, χωρίς φίλια πυρά. Αλλάζεις ομάδα πατώντας την.': 'Shared score, no friendly fire. Tap your team to switch.',
  'Ζόμπι': 'Zombie', 'Ένας ξεκινά μολυσμένος και χτυπά μόνο από κοντά. Όποιον σκοτώνει γίνεται ζόμπι. Οι άνθρωποι νικούν αν αντέξουν.': 'One player starts infected and only hits up close. Anyone they kill becomes a zombie. The humans win if they hold out.',
  'Καταζητούμενος': 'Wanted', 'Ένας έχει τριπλή ζωή και τον κυνηγούν όλοι. Όποιος τον σκοτώσει παίρνει 2 πόντους και τη θέση του.': 'One player has triple health and everyone hunts them. Whoever kills them gets 2 points and takes their place.',

  // Σκανάρισμα
  'Βγάλε φωτογραφία': 'Take a photo', 'Αποθήκευση': 'Save', 'Μπλούζα: {0}': 'Shirt: {0}', 'Βάλε τον παίκτη στο πλαίσιο και βγάλε φωτογραφία.': 'Put the player in the frame and take a photo.',
  'Δεν βλέπω άνθρωπο ακόμα. Δείξε τον από τη μέση και πάνω.': "I can't see a person yet. Show them from the waist up.", 'Τον βλέπω, αλλά είναι μακριά. Πλησίασε λίγο.': 'I can see them, but they are too far. Move a bit closer.', 'Τον βλέπω. Πάτα το κουμπί όταν φαίνεται καθαρά η μπλούζα.': 'I can see them. Press the button when the shirt is clearly visible.',
  'Κοιτάω τη φωτογραφία…': 'Checking the photo…', 'Δεν βρήκα άνθρωπο σε αυτή τη φωτογραφία. Βγάλε άλλη, από τη μέση και πάνω.': 'No person found in this photo. Take another one, from the waist up.',
  'Μοιάζει πολύ με τη μπλούζα: {0}. Καλύτερα να αλλάξει ο ένας, αλλιώς θα τους μπερδεύει.': 'It looks a lot like the shirt of {0}. One of them should change, or they will get mixed up.', 'Αυτή είναι η μπλούζα; Αν το πλαίσιο δεν έπεσε πάνω της, βγάλε άλλη.': 'Is this the shirt? If the outline missed it, take another photo.', 'Αποθηκεύτηκε: {0}': 'Saved: {0}',
  'μαύρο': 'black', 'άσπρο': 'white', 'γκρι': 'grey', 'κόκκινο': 'red', 'καφέ': 'brown', 'πορτοκαλί': 'orange', 'κίτρινο': 'yellow', 'πράσινο': 'green', 'γαλάζιο': 'light blue', 'μπλε': 'blue', 'μωβ': 'purple', 'ροζ': 'pink', 'σκούρο ': 'dark ',

  // Όπλα και κουμπιά
  'Πιστόλι': 'Pistol', 'Τουφέκι': 'Rifle', 'Καραμπίνα': 'Shotgun', 'Μαχαίρι': 'Knife', 'Νύχια': 'Claws', 'Νύχια: πλησίασε στα 2 μέτρα και χτύπα': 'Claws: get within 2 metres and hit', 'Χειροβομβίδα': 'Grenade', 'Τέλος': 'End',
  'Πυρ': 'Fire', 'Χτύπα': 'Hit', 'ζουμ': 'zoom', 'γέμισμα': 'reload', 
  'Σύρε προς τα πάνω για όλη την οθόνη': 'Swipe up for full screen', 'Παίζει και στο πλάι': 'Works sideways too', 'Αν θες, γύρνα το κινητό για να βλέπεις πιο πολύ δεξιά και αριστερά.': 'If you like, turn your phone to see more to the left and right.', 'Χειροβομβίδα! Κρύψου!': 'Grenade! Take cover!',

  // Αγώνας
  'Είσαι το ζόμπι. Κυνήγησέ τους!': 'You are the zombie. Hunt them!', 'Ένα ζόμπι είναι ανάμεσά σας. Τρέξε!': 'There is a zombie among you. Run!', 'Είσαι ο καταζητούμενος!': 'You are wanted!',
  'Πολύ σκοτεινά για να ξεχωρίσει μπλούζες. Ανάψτε ένα φως.': 'Too dark to tell shirts apart. Turn on a light.',
  'Φορτώνει η αναγνώριση…': 'Loading recognition…', '{0}, {1} μ.': '{0}, {1} m', '{0}, δικός σου': '{0}, on your side', 'Άγνωστο χρώμα': 'Unknown colour', 'Εσύ': 'You',
  'Βιάστηκες!': 'Too early!', 'Βιάστηκε!': 'They were too early!', 'Κανείς': 'Nobody', 'Τον πρόλαβες!': 'You were faster!', 'Σε πρόλαβε: {0}': '{0} was faster', 'Γύρος {0}': 'Round {0}', 'Κανείς δεν πέτυχε': 'Nobody hit', 'Πάμε ξανά': "Let's go again", 'Περίμενε τον επόμενο γύρο': 'Wait for the next round', 'ΡΙΞΕ!': 'SHOOT!', 'Κατέβασε το κινητό!': 'Lower your phone!', 'Κινητά κάτω': 'Phones down', 'Περιμένουμε: {0}': 'Waiting for {0}', 'Σταθείτε αντικριστά': 'Stand facing each other', 'Περίμενε το σήμα…': 'Wait for the signal…',
  'Πάρε: {0}': 'Take: {0}', 'με χειροβομβίδα': 'with a grenade', 'με μαχαίρι': 'with a knife', 'με τα νύχια': 'with claws', 'για εκδίκηση': 'in revenge', 'με headshot': 'with a headshot',
  '{0}+{1} πόντοι': '{0}+{1} points', 'Εκδίκηση! ': 'Revenge! ', 'Εκδίκηση!': 'Revenge!', 'Μαχαιριά! Τρεις πόντοι!': 'Knife kill! Three points!', 'Ασταμάτητος!': 'Unstoppable!', 'Τριπλό!': 'Triple kill!', 'Διπλό!': 'Double kill!', 'Χέντσοτ!': 'Headshot!', 'Πρώτο αίμα!': 'First blood!', 'Τον έφαγες!': 'You got them!',
  ', {0} μ.': ', {0} m', '{0} μ.': '{0} m', 'Πάμε!': 'Go!', 'Μόλις ξαναμπήκε, έχει προστασία': 'Just respawned, still protected', '{0} ζόμπι': '{0} a zombie', 'Έγινες': 'You became', '{0} έγινε': '{0} became', 'Έγινες ζόμπι!': 'You are a zombie now!', 'Κι άλλο ζόμπι!': 'Another zombie!',
  'Καταζητείσαι!': 'You are wanted!', 'Καταζητείται: {0}': 'Wanted: {0}', 'Τώρα καταζητείσαι εσύ!': 'Now you are wanted!', 'Νέος καταζητούμενος!': 'New wanted player!', '+1 πόντος': '+1 point', '+{0} ζωή, ακόμα {1} για πόντο': '+{0} health, {1} more for a point', 'Είσαι ήδη γεμάτος': 'You are already full', 'Ξαναγεμίζει σε {0}″': 'Refills in {0}″',
  'Άνθρωπος': 'Human', 'Καταζητείσαι': 'You are wanted', 'Κυνηγός': 'Hunter', 'Ομάδα Α': 'Team A', 'Ομάδα Β': 'Team B', 'Μένει ένα λεπτό!': 'One minute left!', 'Δέκα δευτερόλεπτα!': 'Ten seconds!', 'Διπλό damage {0}″': 'Double damage {0}″', 'Χωρίς γέμισμα {0}″': 'No reload {0}″',
  'Σκορπίστε!': 'Spread out!', 'Είσαι το ζόμπι': 'You are the zombie', 'Φύγε από το ζόμπι': 'Get away from the zombie', 'Σε κυνηγούν όλοι': 'Everyone is hunting you', 'Στόχος: {0}': 'Target: {0}', 'Γίνεσαι ζόμπι': 'You are turning into a zombie', 'Σε σκότωσε: {0}': 'Killed by: {0}', 'Απομακρύνσου πριν ξαναμπείς': 'Move away before you respawn', 'εκτός, {0}″': 'out, {0}″', 'εκτός': 'out',

  // Σταθμοί
  'Ζωή': 'Health', '+50 ζωή': '+50 health', 'Σφαίρες': 'Ammo', '20 δευτερόλεπτα χωρίς γέμισμα': '20 seconds without reloading', 'Χειροβομβίδες': 'Grenades', 'γεμάτες χειροβομβίδες': 'full grenades', 'Διπλό damage': 'Double damage', 'διπλό damage για 15 δευτερόλεπτα': 'double damage for 15 seconds',
  'Σταθμοί, Camera Shooter': 'Stations, Camera Shooter', 'Σταθμοί για τους τοίχους': 'Stations for the walls', 'Τύπωσε': 'Print',
  'Τύπωσε τις τέσσερις σελίδες και κόλλησέ τις στο ύψος του στήθους, μακριά τη μία από την άλλη. Στο παιχνίδι στάσου έως 1,5 μέτρο, σημάδεψε το σχέδιο και πάτα «Πάρε». Κάθε σταθμός ξαναγεμίζει σε 40 δευτερόλεπτα, για όλους μαζί.': 'Print the four pages and stick them at chest height, far from each other. In the game, stand within 1.5 metres, aim at the pattern and tap "Take". Each station refills in 40 seconds, for everyone at once.',

  // Κουτί ζωής
  'Πέφτει ζωή!': 'Health drop!', 'Σημάδεψε το κουτί και κράτα πατημένο το κουμπί': 'Aim at the box and hold the button', 'Κράτα το πατημένο για να έρθει η ζωή': 'Hold to pull the health to you', '+{0} ζωή': '+{0} health',

  // Εχθροί του υπολογιστή
  'Τέρατα': 'Monsters', 'Λύκοι': 'Wolves', 'Τρομοκράτες': 'Terrorists', 'Τανκς': 'Tanks', 'Τέρας': 'Monster', 'Λύκος': 'Wolf', 'Τρομοκράτης': 'Terrorist', 'Τανκ': 'Tank', 'Έρχονται drones!': 'Drones incoming!', 'Τέρας!': 'Monster!', 'Λύκοι!': 'Wolves!', 'Τρομοκράτες!': 'Terrorists!', 'Τανκ!': 'Tank!', 'Καθάρισε!': 'All clear!', 'Κύμα {0}': 'Wave {0}', 'Χωρίς άδεια κίνησης οι εχθροί μένουν μπροστά σου': 'Without motion permission, the enemies stay in front of you', 'Έτοιμος;': 'Ready?', '{0} πόντοι': '{0} points',
  'Έφτασες στο κύμα {0}': 'You reached wave {0}', 'έριξες {0}': 'took down {0}', 'ευστοχία {0}%': 'accuracy {0}%', 'Νέο ρεκόρ!': 'New record!', 'Ρεκόρ: {0}': 'Record: {0}', 'Σε έριξαν!': 'They got you!', 'Αρχική': 'Home',

  // Τέλος αγώνα
  'Πόντοι': 'Points', 'Ισοπαλία': 'Draw', 'Νίκησες!': 'You won!', 'Νικητής: {0}': 'Winner: {0}', 'Νίκησε η ομάδα Α': 'Team A won', 'Νίκησε η ομάδα Β': 'Team B won', 'Νίκησαν τα ζόμπι': 'The zombies won', 'Οι άνθρωποι άντεξαν': 'The humans held out', 'Ευστοχία {0}%': 'Accuracy {0}%', '{0} kills στη σειρά': '{0} kill streak', 'Πιο γρήγορη βολή {0}″': 'Fastest shot {0}″', 'Νέο γύρο ξεκινά όποιος έφτιαξε το δωμάτιο.': 'Whoever made the room starts the next match.', 'Ισοπαλία!': 'Draw!', 'Νίκη!': 'Victory!', 'Έχασες. Πάμε ξανά!': "You lost. Let's go again!",
  'Βραδιά, αγώνας {0} από {1}': 'Game night, match {0} of {1}', 'Μοιράζεσαι την κούπα!': 'You share the cup!', 'Πήρες την κούπα!': 'You won the cup!', 'Η κούπα: {0}': 'The cup goes to {0}', ' και ': ' and ', 'Νέα βραδιά': 'New game night', 'Επόμενος αγώνας': 'Next match',
  'Τα kills σου': 'Your kills', 'Μένουν μόνο στο κινητό σου και σβήνουν στον επόμενο αγώνα. Πάτα μία για να τη στείλεις ή να την κρατήσεις.': 'They stay only on your phone and are deleted at the next match. Tap one to send or keep it.', 'Κλείσιμο': 'Close', 'Στείλε ή κράτα': 'Send or keep',
  '{0} χαμένες βολές: {1}.': '{0} missed shots: {1}.', 'Καμία χαμένη βολή σε αυτόν τον αγώνα.': 'No missed shots in this match.', 'Στείλε τις τελευταίες 10': 'Send the last 10', 'Δείχνουν όποιον ήταν μπροστά στην κάμερα. Στείλε τες μόνο αν συμφωνεί.': 'They show whoever was in front of the camera. Send them only if that person agrees.',
  'δεν βρήκε άνθρωπο': 'no person found', 'δεν κατάλαβε ποιος είναι': 'could not tell who it was', 'δίπλα από τον στόχο': 'next to the target', 'μακριά για αυτό το όπλο': 'too far for this weapon', '{0}μ {1}: {2}': '{0}m {1}: {2}', 'σώμα': 'body', 'πλαίσιο': 'box', '{0} | {1} | ζουμ {2}': '{0} | {1} | zoom {2}', '{0}x{1}, αναγνώριση {2} ms, {3}': '{0}x{1}, recognition {2} ms, {3}', 'άλλο': 'other',

  // Μυστικές αποστολές
  'Μυστική αποστολή': 'Secret mission', '+{0} πόντοι, μην το πεις': "+{0} points, don't tell anyone", 'Πέτυχε!': 'Done!', 'Η αποστολή πέτυχε!': 'Mission accomplished!', 'Η αποστολή πέτυχε! +{0} πόντοι': 'Mission accomplished! +{0} points', 'Νέα μυστική αποστολή: {0}': 'New secret mission: {0}', 'Αποστολή: {0}, +{1}': 'Mission: {0}, +{1}', 'Αποστολή: {0}, δεν πέτυχε': 'Mission: {0}, failed',
  'Κάνε ένα kill με μαχαίρι': 'Get a kill with the knife', 'Κάνε ένα kill με χειροβομβίδα': 'Get a kill with a grenade', 'Κάνε 2 kills με καραμπίνα': 'Get 2 kills with the shotgun', 'Κάνε 2 kills με sniper': 'Get 2 kills with the sniper', 'Κάνε 2 kills με πιστόλι': 'Get 2 kills with the pistol', 'Πέτυχε 3 headshot': 'Land 3 headshots', 'Κάνε 3 kills χωρίς να πεθάνεις': 'Get 3 kills without dying', 'Κάνε kill με 3 διαφορετικά όπλα': 'Get kills with 3 different weapons', 'Κάνε ένα kill με 30 ζωή ή κάτω': 'Get a kill with 30 health or less', 'Ρίξε 4 εχθρούς του υπολογιστή': 'Take down 4 computer enemies', 'Πάρε εκδίκηση από όποιον σε σκότωσε': 'Get revenge on whoever killed you', 'Χτύπα στο κεφάλι όποιον είναι πρώτος': 'Headshot whoever is in first place', 'Χτύπα στο κεφάλι τον παίκτη {0}': 'Headshot {0}', 'Κάνε 2 kills στον παίκτη {0}': 'Kill {0} twice',

  // Τίτλοι
  'Πιο γρήγορο χέρι': 'Fastest hand', 'Βιαστικός': 'Trigger-happy', 'Χασάπης': 'Butcher', 'Εκδικητής': 'Avenger', 'Μπουρλοτιέρης': 'Demolition expert', 'Ελεύθερος σκοπευτής': 'Sharpshooter', 'Κυνηγός κεφαλιών': 'Headhunter', 'Ασταμάτητος': 'Unstoppable', 'Ατρόμητος': 'Fearless', 'Σουρωτήρι': 'Bullet magnet', 'Άπιαστος': 'Untouchable', 'Σταθερή αξία': 'Solid player', 'Ειρηνιστής': 'Pacifist',
  '{0} φορά πριν το σήμα': '{0} time before the signal', '{0} φορές πριν το σήμα': '{0} times before the signal', '{0} με μαχαίρι': '{0} with a knife', '{0} εκδικήσεις': '{0} revenge kills', '{0} με χειροβομβίδα': '{0} with a grenade', '{0} με sniper': '{0} with the sniper', 'έριξε {0}': 'shot down {0}', 'έφαγε {0} χτυπήματα': 'took {0} hits', 'κανένας θάνατος': 'no deaths', 'κανένα kill': 'no kills',
};
