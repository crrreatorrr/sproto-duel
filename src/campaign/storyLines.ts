/**
 * Spoken lines from the approved Sproto Duel quest document.
 * Story Pack 1 is not in this tree. The retired Arena Voice sting that would name a watcher is not here.
 * Sprotos are consciousnesses. Nothing in this module names a creator.
 */

export type SpeakerId =
  | 'wizard'
  | 'remote'
  | 'arena'
  | 'sahil'
  | 'obama'
  | 'midget'
  | 'broccoli'
  | 'glowie'
  | 'tinubu'
  | 'rival'
  | 'voice'
  | 'terminal'
  | 'sprotel'
  | 'wilter'
  | 'drone'
  | 'grey'
  | 'screen';

export interface StoryLine {
  speaker: SpeakerId;
  text: string;
  /** A power name, or a short note about when the line fits. Never shown as its own sentence. */
  cue?: string;
  /** Win, lose, or a mid-fight branch. Never shown as its own sentence. */
  pool?: string;
}

export interface StorySection {
  kind: string;
  title: string;
  lines: StoryLine[];
}

export interface StoryQuest {
  id: string;
  title: string;
  sections: StorySection[];
}

export const STORY_QUESTS: readonly StoryQuest[] = [
  {
    "id": "open",
    "title": "OPEN — Channel Changed",
    "sections": [
      {
        "kind": "pre",
        "title": "Pre-quest",
        "lines": [
          {
            "speaker": "wizard",
            "text": "...Bald. Yellow. Holding a stick. Okay."
          },
          {
            "speaker": "wizard",
            "text": "A staff. Fine. A staff.",
            "cue": "squinting at the staff"
          },
          {
            "speaker": "wizard",
            "text": "Even I feel... borrowed."
          },
          {
            "speaker": "remote",
            "text": "NO SIGNAL. NEEDS A COMPUTER."
          },
          {
            "speaker": "wizard",
            "text": "So that's the way out. A computer."
          },
          {
            "speaker": "wizard",
            "text": "And computers cost money. Which I have... some of.",
            "cue": "patting empty robe pockets, then finding a thin jingle of coin"
          },
          {
            "speaker": "wizard",
            "text": "...And everyone heard that."
          },
          {
            "speaker": "wizard",
            "text": "In this place, having money is already a fight."
          },
          {
            "speaker": "screen",
            "text": "Staffs up. One life against each boss."
          },
          {
            "speaker": "arena",
            "text": "The bosses are waiting. They don't like waiting.",
            "cue": "far, as if the court itself is clearing its throat"
          },
          {
            "speaker": "wizard",
            "text": "Yeah. I noticed the heads."
          }
        ]
      },
      {
        "kind": "bark",
        "title": "In-quest barks",
        "lines": [
          {
            "speaker": "remote",
            "text": "NO SIGNAL. NEEDS A COMPUTER."
          },
          {
            "speaker": "wizard",
            "text": "I heard you the first time."
          },
          {
            "speaker": "wizard",
            "text": "Just a wall. For now."
          },
          {
            "speaker": "wizard",
            "text": "Nobody sold me anything yet. That's the nicest thing that's happened all minute."
          }
        ]
      },
      {
        "kind": "result",
        "title": "Win / lose",
        "lines": [
          {
            "speaker": "remote",
            "text": "NO SIGNAL. NEEDS A COMPUTER."
          },
          {
            "speaker": "screen",
            "text": "Staffs up. One life against each boss."
          }
        ]
      },
      {
        "kind": "aftermath",
        "title": "Aftermath",
        "lines": [
          {
            "speaker": "wizard",
            "text": "Keep the coin. Keep the Remote. Buy a door. Don't buy a floor."
          },
          {
            "speaker": "wizard",
            "text": "Last room had a vault that wasn't a room. This one wants a receipt. Cute."
          },
          {
            "speaker": "wizard",
            "text": "Sprotel wasn't kidding about the pockets."
          }
        ]
      }
    ]
  },
  {
    "id": "av",
    "title": "AV — Arena Voice bank",
    "sections": [
      {
        "kind": "sting",
        "title": "Title / pre-countdown (pick 1, ~2.4s)",
        "lines": [
          {
            "speaker": "arena",
            "text": "Staffs up, little wizard. One life. Spend it."
          },
          {
            "speaker": "arena",
            "text": "The bosses are waiting. They don't like waiting."
          },
          {
            "speaker": "arena",
            "text": "Raise your shield on time and the spell comes home to its owner."
          },
          {
            "speaker": "arena",
            "text": "Quiet now. The arena is listening."
          },
          {
            "speaker": "arena",
            "text": "Win, and the spell is yours. Lose, and you learn something anyway."
          },
          {
            "speaker": "arena",
            "text": "Every boss you beat makes the staff a little brighter."
          },
          {
            "speaker": "arena",
            "text": "Steady hands, wizard. Fast feet help too."
          },
          {
            "speaker": "arena",
            "text": "First to fall buys the Butterbeer."
          },
          {
            "speaker": "arena",
            "text": "Another bald hopeful. Good. The staff likes a clean head."
          },
          {
            "speaker": "arena",
            "text": "I've seen a thousand duels. Show me a new one."
          }
        ]
      },
      {
        "kind": "start",
        "title": "Gauntlet start",
        "lines": [
          {
            "speaker": "arena",
            "text": "The Gauntlet begins. One life against each boss. No second chances, no refunds."
          }
        ]
      },
      {
        "kind": "cleared",
        "title": "Gauntlet cleared (results, optional; first story clear should yield to Paid in Full)",
        "lines": [
          {
            "speaker": "arena",
            "text": "Well duelled. The staff remembers, and so will they."
          }
        ]
      },
      {
        "kind": "ko",
        "title": "Player KO / Retry (Wizard, pick 1)",
        "lines": [
          {
            "speaker": "wizard",
            "text": "One life. Yeah. I noticed."
          },
          {
            "speaker": "wizard",
            "text": "Okay. The floor was a floor that time. I thought it was a floor."
          },
          {
            "speaker": "wizard",
            "text": "Still need that computer."
          },
          {
            "speaker": "wizard",
            "text": "I'm not selling. I'm retrying. There's a difference."
          },
          {
            "speaker": "wizard",
            "text": "Borrowed body. Same stubborn."
          }
        ]
      }
    ]
  },
  {
    "id": "campaign",
    "title": "`Campaign` — Boss Gauntlet (the market)",
    "sections": [
      {
        "kind": "pre",
        "title": "Pre-quest",
        "lines": [
          {
            "speaker": "arena",
            "text": "The Gauntlet begins. One life against each boss. No second chances, no refunds."
          },
          {
            "speaker": "wizard",
            "text": "Five fights. Five pitches. One computer."
          },
          {
            "speaker": "remote",
            "text": "NO SIGNAL. NEEDS A COMPUTER."
          },
          {
            "speaker": "wizard",
            "text": "I know. I'm going shopping the hard way."
          }
        ]
      },
      {
        "kind": "bark",
        "title": "In-quest barks (menu / continue)",
        "lines": [
          {
            "speaker": "wizard",
            "text": "Still have the coin. Still have the Remote. Still no signal."
          },
          {
            "speaker": "wizard",
            "text": "Same boss. Same life. Same no."
          },
          {
            "speaker": "remote",
            "text": "NO SIGNAL."
          },
          {
            "speaker": "wizard",
            "text": "Helpful."
          }
        ]
      },
      {
        "kind": "result",
        "title": "Win / lose",
        "lines": [
          {
            "speaker": "arena",
            "text": "The spell is yours. The door is not. Not yet.",
            "cue": "after any fight win, optional"
          },
          {
            "speaker": "arena",
            "text": "One life. The market keeps the receipt.",
            "cue": "after any fight loss"
          }
        ]
      },
      {
        "kind": "aftermath",
        "title": "Aftermath",
        "lines": [
          {
            "speaker": "wizard",
            "text": "I kept it. Let's go buy a door before I get talked out of it.",
            "cue": "only if the player idles on the post-Tinubu menu before the shop, first clear"
          }
        ]
      }
    ]
  },
  {
    "id": "sahil",
    "title": "`sahil` — Fight 1 of 5 — Sahil, the RugMaster",
    "sections": [
      {
        "kind": "pre",
        "title": "Pre-quest (skippable pitch, then the boss card)",
        "lines": [
          {
            "speaker": "sahil",
            "text": "Welcome to the Grand Bazaar, friend! Ooh. What's that in your hand?"
          },
          {
            "speaker": "wizard",
            "text": "A remote."
          },
          {
            "speaker": "sahil",
            "text": "I'll buy it. Honestly? It isn't worth a computer. Not even close. But I like you, so..."
          },
          {
            "speaker": "sahil",
            "text": "A beautiful rug. Designed by Floyd Money Mayweather himself. Holds its value so well, it pays for your computer in one month. Guaranteed."
          },
          {
            "speaker": "wizard",
            "text": "...That's a rug."
          },
          {
            "speaker": "sahil",
            "text": "Every rug comes with a lifetime guarantee. The rug pull is free."
          },
          {
            "speaker": "wizard",
            "text": "The Remote stays with me."
          },
          {
            "speaker": "sahil",
            "text": "Then the rug comes with you. Under your feet. Briefly."
          },
          {
            "speaker": "wizard",
            "text": "I'll stand on stone, thanks."
          },
          {
            "speaker": "sahil",
            "text": "Stone is so last season, friend. Stone doesn't compound."
          }
        ]
      },
      {
        "kind": "intro",
        "title": "Intro card (pick 1)",
        "lines": [
          {
            "speaker": "sahil",
            "text": "Welcome to the Grand Bazaar, friend! Every rug comes with a lifetime guarantee. The lifetime ends when I pull it."
          },
          {
            "speaker": "sahil",
            "text": "One month, friend. One month and that computer's yours. Trust the rug."
          },
          {
            "speaker": "sahil",
            "text": "Floyd signed it himself. Well, someone signed it."
          }
        ]
      },
      {
        "kind": "sting",
        "title": "Arena Voice sting (pick 1, ~2.4s)",
        "lines": [
          {
            "speaker": "arena",
            "text": "First boss. Smile back if you want. Don't sell the Remote."
          },
          {
            "speaker": "arena",
            "text": "Hospitality has a till. Watch the floor."
          }
        ]
      },
      {
        "kind": "bark",
        "title": "In-quest barks (any stage; general bank)",
        "lines": [
          {
            "speaker": "sahil",
            "text": "Step onto my rug, friend. Feels like a floor, doesn't it? For now."
          },
          {
            "speaker": "sahil",
            "text": "Relax, it's a SOFT rug pull. Practically a hug."
          },
          {
            "speaker": "sahil",
            "text": "No refunds. No exchanges. No floor."
          },
          {
            "speaker": "sahil",
            "text": "A rug pull is a magic trick. The money disappears, and I take a bow."
          },
          {
            "speaker": "sahil",
            "text": "Feel that weave? That's one month of compound interest, friend!"
          },
          {
            "speaker": "sahil",
            "text": "I don't sell rugs. I sell the feeling of standing on one."
          },
          {
            "speaker": "sahil",
            "text": "That Remote is junk, friend. Beautiful junk. I'll take it off your hands."
          },
          {
            "speaker": "sahil",
            "text": "Trust is the real currency. Also the rugs. Mostly the rugs."
          },
          {
            "speaker": "sahil",
            "text": "You're walking like a man who thinks ground is included."
          },
          {
            "speaker": "wizard",
            "text": "I'm not buying a floor, Sahil."
          },
          {
            "speaker": "wizard",
            "text": "Guarantees have endings. I can hear yours from here."
          }
        ]
      },
      {
        "kind": "result",
        "title": "Win / lose",
        "lines": [
          {
            "speaker": "sahil",
            "text": "See? The floor was never yours, friend. Still, no refunds.",
            "pool": "lose"
          },
          {
            "speaker": "sahil",
            "text": "A sad day for the customer. A great day for inventory.",
            "pool": "lose"
          },
          {
            "speaker": "sahil",
            "text": "The Remote would have been safer with me. On a shelf. Under a rug.",
            "pool": "lose"
          },
          {
            "speaker": "sahil",
            "text": "No refunds... for me either?",
            "pool": "win"
          },
          {
            "speaker": "sahil",
            "text": "Fine! Keep the remote. Take the rug too. It's... it's worth exactly what it was always worth.",
            "pool": "win"
          },
          {
            "speaker": "sahil",
            "text": "I was only the middleman, friend. The floor was never mine to keep either.",
            "pool": "win"
          },
          {
            "speaker": "wizard",
            "text": "Which is the first honest thing you've said.",
            "cue": "on a win, under his breath",
            "pool": "win"
          }
        ]
      },
      {
        "kind": "aftermath",
        "title": "Aftermath",
        "lines": [
          {
            "speaker": "wizard",
            "text": "Which is?"
          },
          {
            "speaker": "sahil",
            "text": "Ask me in a month!",
            "cue": "already rolling away"
          },
          {
            "speaker": "screen",
            "text": "Pays for itself in one month. Guaranteed. Unravelling slightly."
          },
          {
            "speaker": "wizard",
            "text": "Already starting. Good to know."
          },
          {
            "speaker": "sahil",
            "text": "If the consignment comes due, they'll pull my floor. So. Don't come back asking who supplied it. I don't write that line."
          },
          {
            "speaker": "wizard",
            "text": "Didn't ask."
          }
        ]
      }
    ]
  },
  {
    "id": "sahil-s1",
    "title": "`sahil-s1` — Stage 1 — Friendly Discount",
    "sections": [
      {
        "kind": "pre",
        "title": "Pre-quest (stage cinematic)",
        "lines": [
          {
            "speaker": "arena",
            "text": "Stage 1 of 3. Friendly Discount."
          },
          {
            "speaker": "sahil",
            "text": "First-time customer? The first step is always free. The second step is also free. The floor is not."
          },
          {
            "speaker": "sahil",
            "text": "Please, after you. Mind the rug."
          },
          {
            "speaker": "wizard",
            "text": "I'll mind the rug. I'll also not buy it."
          }
        ]
      },
      {
        "kind": "bark",
        "title": "In-quest barks",
        "lines": [
          {
            "speaker": "sahil",
            "text": "Take your time, friend. Browse. Standing is browsing."
          },
          {
            "speaker": "sahil",
            "text": "That sweep is a courtesy. I'm showing you the stock."
          },
          {
            "speaker": "sahil",
            "text": "A smile is included. The ground is leased."
          },
          {
            "speaker": "sahil",
            "text": "Don't look so serious. This is hospitality."
          },
          {
            "speaker": "sahil",
            "text": "You have a nice stance. It would look better on my merch."
          },
          {
            "speaker": "wizard",
            "text": "Cute shop. Terrible floor policy."
          }
        ]
      },
      {
        "kind": "callout",
        "title": "Callouts",
        "lines": [
          {
            "speaker": "sahil",
            "text": "Deploying $PECS! Chad Thunderpecs' official coin! Flex, pump and... SWEEP!",
            "cue": "Carpet Sweep"
          },
          {
            "speaker": "sahil",
            "text": "Sweep! That's just me dusting the welcome mat!",
            "cue": "Carpet Sweep, variant"
          }
        ]
      },
      {
        "kind": "result",
        "title": "Win / lose",
        "lines": [
          {
            "speaker": "sahil",
            "text": "Still standing? Wonderful. Let's talk terms.",
            "pool": "lose"
          },
          {
            "speaker": "wizard",
            "text": "We weren't talking terms.",
            "pool": "lose"
          }
        ]
      },
      {
        "kind": "aftermath",
        "title": "Aftermath",
        "lines": [
          {
            "speaker": "sahil",
            "text": "Discount's over, friend. You used it up by not buying anything."
          }
        ]
      }
    ]
  },
  {
    "id": "sahil-s2",
    "title": "`sahil-s2` — Stage 2 — No Refunds",
    "sections": [
      {
        "kind": "pre",
        "title": "Pre-quest (stage cinematic)",
        "lines": [
          {
            "speaker": "arena",
            "text": "Stage 2 of 3. No Refunds."
          },
          {
            "speaker": "sahil",
            "text": "Ah. You wanted a receipt. We don't keep those."
          },
          {
            "speaker": "sahil",
            "text": "The oasis is complimentary. The quicksand is also complimentary."
          },
          {
            "speaker": "wizard",
            "text": "No refunds. Cute."
          }
        ]
      },
      {
        "kind": "bark",
        "title": "In-quest barks",
        "lines": [
          {
            "speaker": "sahil",
            "text": "Fine print, friend. Very fine. Almost invisible."
          },
          {
            "speaker": "sahil",
            "text": "You can exchange nothing. You can return nothing. You can sink, though. Sinking is easy."
          },
          {
            "speaker": "sahil",
            "text": "Drink if you must. Kindness is metered."
          },
          {
            "speaker": "sahil",
            "text": "That rain of rugs? Overstock. You're doing me a favor."
          },
          {
            "speaker": "sahil",
            "text": "Partners get terms. Customers get weather."
          },
          {
            "speaker": "wizard",
            "text": "I'm not your customer."
          },
          {
            "speaker": "wizard",
            "text": "And I'm not drinking anything with a till on it twice."
          }
        ]
      },
      {
        "kind": "callout",
        "title": "Callouts",
        "lines": [
          {
            "speaker": "sahil",
            "text": "Inventory clearance! Catch!",
            "cue": "Bazaar Rain"
          },
          {
            "speaker": "sahil",
            "text": "Hold still — that's a fitting!",
            "cue": "Stun"
          },
          {
            "speaker": "sahil",
            "text": "Price adjustment!",
            "cue": "Blast"
          }
        ]
      },
      {
        "kind": "hurt",
        "title": "Hurt",
        "lines": [
          {
            "speaker": "sahil",
            "text": "Ow! That rug was worth a fortune! To me!"
          },
          {
            "speaker": "sahil",
            "text": "You scuffed the merchandise!"
          }
        ]
      },
      {
        "kind": "result",
        "title": "Win / lose",
        "lines": [
          {
            "speaker": "sahil",
            "text": "See? The floor was always a maybe.",
            "cue": "if the player is in quicksand when a line fires"
          },
          {
            "speaker": "sahil",
            "text": "Wonderful. You've read the contract. Now we honor it.",
            "cue": "on surviving to stage 3"
          },
          {
            "speaker": "wizard",
            "text": "There it is."
          }
        ]
      },
      {
        "kind": "aftermath",
        "title": "Aftermath",
        "lines": [
          {
            "speaker": "sahil",
            "text": "Last chance to sell me that Remote, friend. After this, I only sell gravity."
          },
          {
            "speaker": "wizard",
            "text": "Still no."
          }
        ]
      }
    ]
  },
  {
    "id": "sahil-s3",
    "title": "`sahil-s3` — Stage 3 — Full Rug Pull",
    "sections": [
      {
        "kind": "pre",
        "title": "Pre-quest (stage cinematic)",
        "lines": [
          {
            "speaker": "arena",
            "text": "Final Form. Stage 3 of 3. Full Rug Pull."
          },
          {
            "speaker": "sahil",
            "text": "Fine. FULL RUG PULL! Everybody off the floor!"
          },
          {
            "speaker": "sahil",
            "text": "This is the product, friend. You already bought it. You just didn't know."
          },
          {
            "speaker": "wizard",
            "text": "I didn't buy anything."
          },
          {
            "speaker": "sahil",
            "text": "That's what they all say, at the start of the month."
          }
        ]
      },
      {
        "kind": "bark",
        "title": "In-quest barks",
        "lines": [
          {
            "speaker": "sahil",
            "text": "Wait, friend! Partnership! You bring the celebrity, I bring the rug!"
          },
          {
            "speaker": "sahil",
            "text": "Feel that? That's the lifetime ending on schedule."
          },
          {
            "speaker": "sahil",
            "text": "A bow is traditional. Try not to be under the carpet for it."
          },
          {
            "speaker": "sahil",
            "text": "Floyd would have loved this. If Floyd existed. If I had asked him."
          },
          {
            "speaker": "sahil",
            "text": "Don't look so betrayed. Betrayal is a feature."
          },
          {
            "speaker": "wizard",
            "text": "Keep the deal. I'll keep the Remote."
          }
        ]
      },
      {
        "kind": "callout",
        "title": "Callouts",
        "lines": [
          {
            "speaker": "sahil",
            "text": "Incoming: DJ Kale Ripley's $KALE! The drop is coming! The drop... IS the rug!",
            "cue": "Magic Carpet Drop"
          },
          {
            "speaker": "sahil",
            "text": "Three rugs, one floor, zero floor!",
            "cue": "Rug Barrage"
          },
          {
            "speaker": "sahil",
            "text": "Lifetime — expired! Thank you for shopping!",
            "cue": "Ultimate"
          }
        ]
      },
      {
        "kind": "hurt",
        "title": "Hurt / last stand",
        "lines": [
          {
            "speaker": "sahil",
            "text": "You scuffed the merchandise!"
          },
          {
            "speaker": "sahil",
            "text": "Wait, friend! Partnership! You bring the celebrity, I bring the rug!"
          },
          {
            "speaker": "sahil",
            "text": "Fine. FULL RUG PULL! Everybody off the floor!"
          },
          {
            "speaker": "sahil",
            "text": "If this rug fails, someone pulls me! So let's not fail, friend! Let's you fail!"
          }
        ]
      },
      {
        "kind": "result",
        "title": "Win / lose",
        "lines": [
          {
            "speaker": "sahil",
            "text": "No refunds... for me either?"
          },
          {
            "speaker": "wizard",
            "text": "For you either."
          }
        ]
      }
    ]
  },
  {
    "id": "connect-1",
    "title": "CONNECT-1 — Remote / spell after Sahil",
    "sections": [
      {
        "kind": "remote",
        "title": "In-quest (Remote check)",
        "lines": [
          {
            "speaker": "wizard",
            "text": "Still no signal.",
            "cue": "presses The Remote"
          },
          {
            "speaker": "remote",
            "text": "NO SIGNAL. NEEDS A COMPUTER. NOT A RUG."
          },
          {
            "speaker": "wizard",
            "text": "Yeah. I got that."
          }
        ]
      },
      {
        "kind": "reveal",
        "title": "Spell reveal (Magic Carpet)",
        "lines": [
          {
            "speaker": "screen",
            "text": "NEW SPELL LEARNED — MAGIC CARPET. Taken from Sahil, the RugMaster."
          },
          {
            "speaker": "wizard",
            "text": "Okay. This carpet I can actually use."
          },
          {
            "speaker": "wizard",
            "text": "A carpet I take flies. A carpet I buy drops me. Noted."
          }
        ]
      },
      {
        "kind": "aftermath",
        "title": "Aftermath",
        "lines": [
          {
            "speaker": "wizard",
            "text": "Four more. Nobody gets the Remote. Nobody gets the coin."
          }
        ]
      }
    ]
  },
  {
    "id": "obama",
    "title": "`obama` — Fight 2 of 5 — Bitcoin Obama & The Midget, the Pump & Dump Duo",
    "sections": [
      {
        "kind": "pre",
        "title": "Pre-quest (skippable pitch, then the boss card)",
        "lines": [
          {
            "speaker": "obama",
            "text": "My fellow wizards. I need your money. For Pork 2.0."
          },
          {
            "speaker": "midget",
            "text": "And I need it too."
          },
          {
            "speaker": "obama",
            "text": "Why?"
          },
          {
            "speaker": "midget",
            "text": "Just because."
          },
          {
            "speaker": "wizard",
            "text": "What even is Pork 2.0?"
          },
          {
            "speaker": "obama",
            "text": "Once you've funded it, you'll understand."
          },
          {
            "speaker": "midget",
            "text": "I don't need a reason. I'm small. I want things."
          },
          {
            "speaker": "wizard",
            "text": "I'm not funding a mystery, and I'm not funding a mood."
          },
          {
            "speaker": "obama",
            "text": "It is not a mystery. It is a civic duty."
          },
          {
            "speaker": "midget",
            "text": "It's a want. Same wallet."
          },
          {
            "speaker": "wizard",
            "text": "Same no."
          }
        ]
      },
      {
        "kind": "intro",
        "title": "Intro card (pick 1)",
        "lines": [
          {
            "speaker": "obama",
            "text": "Pork 1.0 was a good start. Pork 2.0 is the future. Fund the future."
          },
          {
            "speaker": "midget",
            "text": "Fund me. No reason."
          },
          {
            "speaker": "midget",
            "text": "Your money. Now."
          },
          {
            "speaker": "obama",
            "text": "Ask nicely. It's for Pork 2.0."
          },
          {
            "speaker": "midget",
            "text": "It's for me."
          }
        ]
      },
      {
        "kind": "sting",
        "title": "Arena Voice sting (pick 1, ~2.4s)",
        "lines": [
          {
            "speaker": "arena",
            "text": "Two bosses. Two bars. One extraction. Drop the loud one if you can."
          },
          {
            "speaker": "arena",
            "text": "A chorus is not a crowd of truths. Watch your feet."
          }
        ]
      },
      {
        "kind": "bark",
        "title": "In-quest barks (fight-level, either boss still up)",
        "lines": [
          {
            "speaker": "obama",
            "text": "Pork 2.0 is not an ask. It is a civic duty."
          },
          {
            "speaker": "obama",
            "text": "Do not fade this moment. Fade nothing. Fund it."
          },
          {
            "speaker": "obama",
            "text": "The chart agrees with me. Look at the chart."
          },
          {
            "speaker": "obama",
            "text": "My fellow wizards, this is a once-in-a-loop opportunity."
          },
          {
            "speaker": "midget",
            "text": "Small cap, big dreams! Also I just want your money."
          },
          {
            "speaker": "midget",
            "text": "Pump it because I said so."
          },
          {
            "speaker": "midget",
            "text": "Hey! Pick on someone your own market cap!"
          },
          {
            "speaker": "midget",
            "text": "I saw the rug. I want the rug. Just because."
          },
          {
            "speaker": "midget",
            "text": "He's doing a speech. I'm doing a grab. Guess which one works."
          },
          {
            "speaker": "wizard",
            "text": "Two pitches. Still one no."
          },
          {
            "speaker": "wizard",
            "text": "The floor isn't a floor here either. I noticed."
          }
        ]
      },
      {
        "kind": "slip",
        "title": "Rare phone slip (use at most once per fight, mid-combat, not as a cutscene excuse)",
        "lines": [
          {
            "speaker": "grey",
            "text": "Hold."
          },
          {
            "speaker": "obama",
            "text": "...Who is on this phone?",
            "cue": "almost to himself"
          },
          {
            "speaker": "wizard",
            "text": "You tell me.",
            "cue": "if close enough to hear"
          },
          {
            "speaker": "obama",
            "text": "The campaign is on the phone. The campaign is always on the phone."
          }
        ]
      },
      {
        "kind": "result",
        "title": "Win / lose",
        "lines": [
          {
            "speaker": "obama",
            "text": "A sad day for the campaign. A great day for Pork 2.0.",
            "pool": "lose"
          },
          {
            "speaker": "midget",
            "text": "Mine now. Don't need a reason.",
            "pool": "lose"
          },
          {
            "speaker": "obama",
            "text": "The people have spoken. The people, in this case, are me.",
            "pool": "lose"
          },
          {
            "speaker": "midget",
            "text": "Also me. Mostly me.",
            "pool": "lose"
          },
          {
            "speaker": "obama",
            "text": "Pork 2.0... was so close... the pigs were already in the sky...",
            "pool": "win"
          },
          {
            "speaker": "obama",
            "text": "Fine. Keep your money. Pork 3.0 will be better anyway.",
            "pool": "win"
          },
          {
            "speaker": "midget",
            "text": "Okay. I didn't need it. I just wanted it.",
            "pool": "win"
          },
          {
            "speaker": "midget",
            "text": "Good. More for me. I don't share reasons and I don't share loot.",
            "pool": "obama-down"
          },
          {
            "speaker": "obama",
            "text": "A tragedy. A smaller tragedy. The campaign continues.",
            "pool": "midget-down"
          }
        ]
      },
      {
        "kind": "aftermath",
        "title": "Aftermath",
        "lines": [
          {
            "speaker": "midget",
            "text": "...Can I have the rug, then?"
          },
          {
            "speaker": "wizard",
            "text": "No."
          },
          {
            "speaker": "midget",
            "text": "Just because?"
          },
          {
            "speaker": "wizard",
            "text": "Just because."
          },
          {
            "speaker": "obama",
            "text": "Pork 3.0 will have better pigs. You will wish you had funded 2.0.",
            "cue": "if still audible, already promising a later version"
          },
          {
            "speaker": "wizard",
            "text": "I'll live."
          }
        ]
      }
    ]
  },
  {
    "id": "obama-s1",
    "title": "`obama-s1` — Obama Stage 1 — Pump",
    "sections": [
      {
        "kind": "pre",
        "title": "Pre-quest (stage cinematic; may overlap The Midget's stage 1)",
        "lines": [
          {
            "speaker": "arena",
            "text": "Bitcoin Obama. Stage 1 of 3. Pump."
          },
          {
            "speaker": "obama",
            "text": "Green is the natural color of civic duty. Look at the candles. Look at them go."
          },
          {
            "speaker": "wizard",
            "text": "They're aimed at my feet."
          },
          {
            "speaker": "obama",
            "text": "Growth has a direction. Sometimes down is a kind of up. Fund it."
          }
        ]
      },
      {
        "kind": "bark",
        "title": "In-quest barks",
        "lines": [
          {
            "speaker": "obama",
            "text": "The opening is always up. That's how you know it's honest."
          },
          {
            "speaker": "obama",
            "text": "Pork 2.0 does not wait. History does not wait. You should not wait."
          },
          {
            "speaker": "obama",
            "text": "One phone is enough when the message is this good."
          },
          {
            "speaker": "obama",
            "text": "Hold. I said hold. Holding is a virtue."
          },
          {
            "speaker": "wizard",
            "text": "I'm holding my coin. That's the virtue."
          }
        ]
      },
      {
        "kind": "callout",
        "title": "Callouts",
        "lines": [
          {
            "speaker": "obama",
            "text": "Candles! For the campaign! For the floor! For you, shortly!",
            "cue": "Green Candles"
          },
          {
            "speaker": "obama",
            "text": "A modest contribution.",
            "cue": "Bolts"
          }
        ]
      },
      {
        "kind": "result",
        "title": "Win / lose",
        "lines": [
          {
            "speaker": "obama",
            "text": "The people want more access. I am giving them access. I am giving them another phone.",
            "cue": "on transforming"
          }
        ]
      }
    ]
  },
  {
    "id": "obama-s2",
    "title": "`obama-s2` — Obama Stage 2 — Hype Cycle",
    "sections": [
      {
        "kind": "pre",
        "title": "Pre-quest (stage cinematic)",
        "lines": [
          {
            "speaker": "arena",
            "text": "Bitcoin Obama. Stage 2 of 3. Hype Cycle."
          },
          {
            "speaker": "obama",
            "text": "The calls are coming in. The calls agree with me. You should agree with the calls."
          },
          {
            "speaker": "wizard",
            "text": "That's a lot of phones for one no."
          }
        ]
      },
      {
        "kind": "bark",
        "title": "In-quest barks",
        "lines": [
          {
            "speaker": "obama",
            "text": "Everyone is calling. That is called consensus."
          },
          {
            "speaker": "obama",
            "text": "Do not fade. Fading is anti-pork."
          },
          {
            "speaker": "obama",
            "text": "If you feel crowded, that is adoption."
          },
          {
            "speaker": "obama",
            "text": "The second phone is for emergencies. This is an emergency. Fund it."
          },
          {
            "speaker": "wizard",
            "text": "I'll break the lock. I'm not joining the call."
          }
        ]
      },
      {
        "kind": "callout",
        "title": "Callouts",
        "lines": [
          {
            "speaker": "obama",
            "text": "Take the call! Take all of the calls!",
            "cue": "Shill Calls"
          },
          {
            "speaker": "obama",
            "text": "A surge of public interest!",
            "cue": "Blast"
          }
        ]
      },
      {
        "kind": "hurt",
        "title": "Hurt",
        "lines": [
          {
            "speaker": "obama",
            "text": "The campaign is experiencing turbulence. That's growth."
          }
        ]
      },
      {
        "kind": "result",
        "title": "Win / lose",
        "lines": [
          {
            "speaker": "obama",
            "text": "Very well. We reallocate. We do not dump. We never dump. We...",
            "cue": "on transforming"
          }
        ]
      }
    ]
  },
  {
    "id": "obama-s3",
    "title": "`obama-s3` — Obama Stage 3 — Dump",
    "sections": [
      {
        "kind": "pre",
        "title": "Pre-quest (stage cinematic)",
        "lines": [
          {
            "speaker": "arena",
            "text": "Bitcoin Obama. Final Form. Stage 3 of 3. Dump."
          },
          {
            "speaker": "obama",
            "text": "Dump? Already? Pork 2.0 does not dump. It... reallocates."
          },
          {
            "speaker": "wizard",
            "text": "There it is. The product."
          }
        ]
      },
      {
        "kind": "bark",
        "title": "In-quest barks",
        "lines": [
          {
            "speaker": "obama",
            "text": "The pit is a feature. Liquidity has to go somewhere."
          },
          {
            "speaker": "obama",
            "text": "Hold. Dump. Hold. The chart is a conversation."
          },
          {
            "speaker": "obama",
            "text": "Do not look down. Down is where the future is being reallocated."
          },
          {
            "speaker": "obama",
            "text": "This is still civic. Civic can be vertical."
          },
          {
            "speaker": "wizard",
            "text": "You said hold."
          },
          {
            "speaker": "obama",
            "text": "I also said the future. The future is a flexible term."
          }
        ]
      },
      {
        "kind": "callout",
        "title": "Callouts",
        "lines": [
          {
            "speaker": "obama",
            "text": "Pump! And — for the campaign — dump!",
            "cue": "Pump & Dump volley"
          },
          {
            "speaker": "obama",
            "text": "Liquidation is just a strong word for sharing.",
            "cue": "Liquidation rings"
          },
          {
            "speaker": "obama",
            "text": "Pork 2.0, full allocation!",
            "cue": "Ultimate"
          }
        ]
      },
      {
        "kind": "hurt",
        "title": "Hurt / last stand",
        "lines": [
          {
            "speaker": "obama",
            "text": "Dump? Already? Pork 2.0 does not dump. It... reallocates."
          },
          {
            "speaker": "obama",
            "text": "The pigs were already in the sky..."
          },
          {
            "speaker": "obama",
            "text": "...Who is on this phone?",
            "cue": "rare, if the phone slip has not been used yet"
          }
        ]
      }
    ]
  },
  {
    "id": "midget-s1",
    "title": "`midget-s1` — The Midget Stage 1 — Small Cap",
    "sections": [
      {
        "kind": "pre",
        "title": "Pre-quest (stage cinematic; may overlap Obama's stage 1)",
        "lines": [
          {
            "speaker": "arena",
            "text": "The Midget. Stage 1 of 3. Small Cap."
          },
          {
            "speaker": "midget",
            "text": "I'm small. I want things. That's the whole pitch."
          },
          {
            "speaker": "wizard",
            "text": "At least you're honest."
          },
          {
            "speaker": "midget",
            "text": "Honesty is not a discount."
          }
        ]
      },
      {
        "kind": "bark",
        "title": "In-quest barks",
        "lines": [
          {
            "speaker": "midget",
            "text": "Small cap, big dreams! Also I just want your money."
          },
          {
            "speaker": "midget",
            "text": "Don't call me cute. Call me paid."
          },
          {
            "speaker": "midget",
            "text": "He has a campaign. I have a hand. Guess which one is in your pocket."
          },
          {
            "speaker": "midget",
            "text": "I don't need a reason. Reasons are for tall people."
          },
          {
            "speaker": "wizard",
            "text": "You're very loud for a footnote."
          },
          {
            "speaker": "midget",
            "text": "Footnotes get paid too. Just because."
          }
        ]
      },
      {
        "kind": "callout",
        "title": "Callouts",
        "lines": [
          {
            "speaker": "midget",
            "text": "STOMP. That's a yes from me.",
            "cue": "Tantrum Stomp"
          },
          {
            "speaker": "midget",
            "text": "Mine!",
            "cue": "Bolts"
          }
        ]
      },
      {
        "kind": "result",
        "title": "Win / lose",
        "lines": [
          {
            "speaker": "midget",
            "text": "Up. I decided. Up.",
            "cue": "on transforming"
          }
        ]
      }
    ]
  },
  {
    "id": "midget-s2",
    "title": "`midget-s2` — The Midget Stage 2 — To the Moon",
    "sections": [
      {
        "kind": "pre",
        "title": "Pre-quest (stage cinematic)",
        "lines": [
          {
            "speaker": "arena",
            "text": "The Midget. Stage 2 of 3. To the Moon."
          },
          {
            "speaker": "midget",
            "text": "Moon. Now. Don't ask where. Up is the where."
          },
          {
            "speaker": "wizard",
            "text": "That's not a place."
          },
          {
            "speaker": "midget",
            "text": "It's my place. Just because."
          }
        ]
      },
      {
        "kind": "bark",
        "title": "In-quest barks",
        "lines": [
          {
            "speaker": "midget",
            "text": "Pump it because I said so."
          },
          {
            "speaker": "midget",
            "text": "If I jump high enough, your money comes with me."
          },
          {
            "speaker": "midget",
            "text": "The moon owes me. I decided that too."
          },
          {
            "speaker": "midget",
            "text": "Don't land. Landing is for people who had a plan."
          },
          {
            "speaker": "wizard",
            "text": "I'm staying on whatever this floor is."
          }
        ]
      },
      {
        "kind": "callout",
        "title": "Callouts",
        "lines": [
          {
            "speaker": "midget",
            "text": "TO THE MOON! I don't know what that means! I like it!",
            "cue": "To the Moon strike"
          },
          {
            "speaker": "midget",
            "text": "Boost!",
            "cue": "Blast"
          },
          {
            "speaker": "midget",
            "text": "Hold still, I'm ascending!",
            "cue": "Stun"
          }
        ]
      },
      {
        "kind": "hurt",
        "title": "Hurt",
        "lines": [
          {
            "speaker": "midget",
            "text": "Hey! Pick on someone your own market cap!"
          }
        ]
      },
      {
        "kind": "result",
        "title": "Win / lose",
        "lines": [
          {
            "speaker": "midget",
            "text": "Squeeze time. I wanted a squeeze. So there is a squeeze.",
            "cue": "on transforming"
          }
        ]
      }
    ]
  },
  {
    "id": "midget-s3",
    "title": "`midget-s3` — The Midget Stage 3 — Short Squeeze",
    "sections": [
      {
        "kind": "pre",
        "title": "Pre-quest (stage cinematic)",
        "lines": [
          {
            "speaker": "arena",
            "text": "The Midget. Final Form. Stage 3 of 3. Short Squeeze."
          },
          {
            "speaker": "midget",
            "text": "Short squeeze! Not because of a stream. Because I want one."
          },
          {
            "speaker": "wizard",
            "text": "Pigs. Of course there are pigs."
          },
          {
            "speaker": "midget",
            "text": "They were available. I wanted them. That's policy."
          }
        ]
      },
      {
        "kind": "bark",
        "title": "In-quest barks",
        "lines": [
          {
            "speaker": "midget",
            "text": "I saw the rug. I want the rug. Just because."
          },
          {
            "speaker": "midget",
            "text": "The sky is pigs now. You're welcome."
          },
          {
            "speaker": "midget",
            "text": "Squeeze means I get it and you don't. Simple."
          },
          {
            "speaker": "midget",
            "text": "I will want this after I have it. I will want the next thing too."
          },
          {
            "speaker": "wizard",
            "text": "You can want it. You're not getting it."
          }
        ]
      },
      {
        "kind": "callout",
        "title": "Callouts",
        "lines": [
          {
            "speaker": "midget",
            "text": "Moon shots! All of them mine!",
            "cue": "Moon Shot volley"
          },
          {
            "speaker": "midget",
            "text": "PIGS! I asked for pigs! I got pigs!",
            "cue": "Pig Rain"
          },
          {
            "speaker": "midget",
            "text": "SQUEEZE! JUST BECAUSE!",
            "cue": "Ultimate"
          }
        ]
      },
      {
        "kind": "hurt",
        "title": "Hurt / last stand",
        "lines": [
          {
            "speaker": "midget",
            "text": "Short squeeze! Not because of a stream. Because I want one."
          },
          {
            "speaker": "midget",
            "text": "Okay — okay — I still want it!"
          }
        ]
      },
      {
        "kind": "result",
        "title": "Win / lose",
        "lines": [
          {
            "speaker": "midget",
            "text": "Okay. I didn't need it. I just wanted it.",
            "pool": "win"
          }
        ]
      }
    ]
  },
  {
    "id": "connect-2",
    "title": "CONNECT-2 — Remote / spell after the Duo",
    "sections": [
      {
        "kind": "remote",
        "title": "In-quest (Remote check)",
        "lines": [
          {
            "speaker": "remote",
            "text": "SIGNAL TRACE: BLOCKCHAIN VOID — DEAD END."
          },
          {
            "speaker": "wizard",
            "text": "Yeah, I noticed the floor wasn't a floor here either."
          },
          {
            "speaker": "wizard",
            "text": "Networks with no door. Charts with no exit. Cute room."
          }
        ]
      },
      {
        "kind": "reveal",
        "title": "Spell reveal (Pump It)",
        "lines": [
          {
            "speaker": "screen",
            "text": "NEW SPELL LEARNED — PUMP IT. Taken from Bitcoin Obama & The Midget."
          },
          {
            "speaker": "wizard",
            "text": "Number go up. For me, this time."
          }
        ]
      },
      {
        "kind": "aftermath",
        "title": "Aftermath",
        "lines": [
          {
            "speaker": "wizard",
            "text": "Three more. Still not funding Pork anything."
          }
        ]
      }
    ]
  },
  {
    "id": "broccoli",
    "title": "`broccoli` — Fight 3 of 5 — Broccoli Head, the Floret Lord",
    "sections": [
      {
        "kind": "pre",
        "title": "Pre-quest (skippable pitch, then the boss card)",
        "lines": [
          {
            "speaker": "broccoli",
            "text": "Yo chat, we're live! Floret Lord, LA Vape Cabal. Smash that like before I smash this wizard."
          },
          {
            "speaker": "wizard",
            "text": "Why do you need my money?"
          },
          {
            "speaker": "broccoli",
            "text": "Bro. The other broccoli heads got bigger florets. I'm getting mogged in my own field. Fr fr."
          },
          {
            "speaker": "broccoli",
            "text": "Your wallet's giving donation goal. Just saying."
          },
          {
            "speaker": "wizard",
            "text": "I'm not donating to your hair."
          },
          {
            "speaker": "broccoli",
            "text": "It's not hair, bro, it's a whole brand. Chat, he doesn't even know."
          },
          {
            "speaker": "wizard",
            "text": "Chat isn't here for me."
          },
          {
            "speaker": "broccoli",
            "text": "Chat is here for whoever's winning. Be so for real."
          }
        ]
      },
      {
        "kind": "intro",
        "title": "Intro card (pick 1)",
        "lines": [
          {
            "speaker": "broccoli",
            "text": "Yo chat, we're live! Floret Lord, LA Vape Cabal. Smash that like before I smash this wizard."
          },
          {
            "speaker": "broccoli",
            "text": "Lowkey I need to impress the other broccoli heads. So like... give me your money, no cap."
          },
          {
            "speaker": "broccoli",
            "text": "Chat, bro thinks he's keeping his money. That's so cooked."
          }
        ]
      },
      {
        "kind": "sting",
        "title": "Arena Voice sting (pick 1, ~2.4s)",
        "lines": [
          {
            "speaker": "arena",
            "text": "The stream is live. The crowd is not your friend. Staffs up anyway."
          },
          {
            "speaker": "arena",
            "text": "Third boss. Loud room. Keep your coin off the donation goal."
          }
        ]
      },
      {
        "kind": "bark",
        "title": "In-quest barks (any stage; general bank)",
        "lines": [
          {
            "speaker": "broccoli",
            "text": "Chat says you're mid."
          },
          {
            "speaker": "broccoli",
            "text": "This fight is NOT the vibe."
          },
          {
            "speaker": "broccoli",
            "text": "Chat, he dodged that? Bro's got zero rizz but okay."
          },
          {
            "speaker": "broccoli",
            "text": "Clip it, clip it! ...Wait, don't clip that."
          },
          {
            "speaker": "broccoli",
            "text": "Buy the dip! I AM the dip! ...Old joke, chat. You had to be there."
          },
          {
            "speaker": "broccoli",
            "text": "Your mana's looking broke. Respectfully."
          },
          {
            "speaker": "broccoli",
            "text": "Grey-suit sponsor said smash. So I'm smashing. That's the deal."
          },
          {
            "speaker": "broccoli",
            "text": "The other florets are watching. Don't make me look small in my own field."
          },
          {
            "speaker": "wizard",
            "text": "I'm not content."
          },
          {
            "speaker": "wizard",
            "text": "Impress them with your own wallet."
          }
        ]
      },
      {
        "kind": "result",
        "title": "Win / lose",
        "lines": [
          {
            "speaker": "broccoli",
            "text": "Chat, we did it. Donate. I said donate. The other florets are watching.",
            "pool": "lose"
          },
          {
            "speaker": "broccoli",
            "text": "L plus ratio plus you should've subscribed.",
            "pool": "lose"
          },
          {
            "speaker": "broccoli",
            "text": "Chat... chat, don't clip that...",
            "pool": "win"
          },
          {
            "speaker": "broccoli",
            "text": "Massive L. The other broccoli heads are gonna roast me. Like, actually. With garlic.",
            "pool": "win"
          },
          {
            "speaker": "broccoli",
            "text": "Okay, you ate. I'll admit it. Lowkey.",
            "pool": "win"
          },
          {
            "speaker": "broccoli",
            "text": "Streaming's dead anyway fr. I'm gonna... bundle.",
            "pool": "win"
          }
        ]
      },
      {
        "kind": "aftermath",
        "title": "Aftermath",
        "lines": [
          {
            "speaker": "screen",
            "text": "gonna bundle."
          },
          {
            "speaker": "wizard",
            "text": "New costume already. That was fast."
          },
          {
            "speaker": "broccoli",
            "text": "Streaming's dead anyway fr. I'm gonna... bundle.",
            "cue": "from the pavement, if still talking"
          },
          {
            "speaker": "wizard",
            "text": "That's not leaving. That's changing hats."
          }
        ]
      }
    ]
  },
  {
    "id": "broccoli-s1",
    "title": "`broccoli-s1` — Stage 1 — Sprout",
    "sections": [
      {
        "kind": "pre",
        "title": "Pre-quest (stage cinematic)",
        "lines": [
          {
            "speaker": "arena",
            "text": "Stage 1 of 3. Sprout."
          },
          {
            "speaker": "broccoli",
            "text": "Starting small for the intro, chat. Don't scroll. The glow-up is a whole arc."
          },
          {
            "speaker": "wizard",
            "text": "I'm already being clipped. Great."
          }
        ]
      },
      {
        "kind": "bark",
        "title": "In-quest barks",
        "lines": [
          {
            "speaker": "broccoli",
            "text": "Chat, say hi to the wizard. He's shy. He's broke. He's mid."
          },
          {
            "speaker": "broccoli",
            "text": "Florets incoming. That's merch, basically."
          },
          {
            "speaker": "broccoli",
            "text": "Don't look at the camera like that. This is my city."
          },
          {
            "speaker": "broccoli",
            "text": "Small vape, big plans, bigger florets than yours."
          },
          {
            "speaker": "wizard",
            "text": "I don't have florets."
          },
          {
            "speaker": "broccoli",
            "text": "Exactly. Tragic."
          }
        ]
      },
      {
        "kind": "callout",
        "title": "Callouts",
        "lines": [
          {
            "speaker": "broccoli",
            "text": "Floret Mortar inbound, clip it, clip it!",
            "cue": "Floret Mortar"
          },
          {
            "speaker": "broccoli",
            "text": "Pew pew, that's content.",
            "cue": "Bolts"
          }
        ]
      },
      {
        "kind": "result",
        "title": "Win / lose",
        "lines": [
          {
            "speaker": "broccoli",
            "text": "Okay chat, we're going Overgrown. Don't go anywhere. Donation goal is still up.",
            "cue": "on transforming"
          }
        ]
      }
    ]
  },
  {
    "id": "broccoli-s2",
    "title": "`broccoli-s2` — Stage 2 — Overgrown",
    "sections": [
      {
        "kind": "pre",
        "title": "Pre-quest (stage cinematic)",
        "lines": [
          {
            "speaker": "arena",
            "text": "Stage 2 of 3. Overgrown."
          },
          {
            "speaker": "broccoli",
            "text": "See? Glow-up. The other broccoli heads can eat that. With ranch, later, not now."
          },
          {
            "speaker": "wizard",
            "text": "That's a lot of cloud for one person."
          },
          {
            "speaker": "broccoli",
            "text": "It's a cabal, bro. We share air. Subscriber-only, though."
          }
        ]
      },
      {
        "kind": "bark",
        "title": "In-quest barks",
        "lines": [
          {
            "speaker": "broccoli",
            "text": "Don't breathe if you're not subscribed. That's like, basic manners."
          },
          {
            "speaker": "broccoli",
            "text": "Growth is proof. Proof of growth. You wouldn't get it."
          },
          {
            "speaker": "broccoli",
            "text": "Hydrant's for me. Runoff's for you. That's called branding."
          },
          {
            "speaker": "broccoli",
            "text": "Chat, if he uses my cloud I'm reporting him for stealing vibes."
          },
          {
            "speaker": "wizard",
            "text": "I'll use the cover. I'm not joining the cabal."
          }
        ]
      },
      {
        "kind": "callout",
        "title": "Callouts",
        "lines": [
          {
            "speaker": "broccoli",
            "text": "Hotbox! Don't breathe, it's subscriber-only air.",
            "cue": "Hotbox"
          },
          {
            "speaker": "broccoli",
            "text": "That's a gift-sub of pain.",
            "cue": "Blast"
          },
          {
            "speaker": "broccoli",
            "text": "Hold that pose for the thumbnail!",
            "cue": "Stun"
          }
        ]
      },
      {
        "kind": "hurt",
        "title": "Hurt",
        "lines": [
          {
            "speaker": "broccoli",
            "text": "Hold on, my hair's in a drawdown."
          },
          {
            "speaker": "broccoli",
            "text": "Bro, you're hitting the streamer?! Chat, report him!"
          }
        ]
      },
      {
        "kind": "result",
        "title": "Win / lose",
        "lines": [
          {
            "speaker": "broccoli",
            "text": "Fine. Colossus. If I'm going down I'm going huge.",
            "cue": "on transforming"
          }
        ]
      }
    ]
  },
  {
    "id": "broccoli-s3",
    "title": "`broccoli-s3` — Stage 3 — Floret Colossus",
    "sections": [
      {
        "kind": "pre",
        "title": "Pre-quest (stage cinematic)",
        "lines": [
          {
            "speaker": "arena",
            "text": "Final Form. Stage 3 of 3. Floret Colossus."
          },
          {
            "speaker": "broccoli",
            "text": "Floret Colossus! Smash that like, I'm smashing this wizard!"
          },
          {
            "speaker": "wizard",
            "text": "There you are. Sort of."
          },
          {
            "speaker": "broccoli",
            "text": "I'm a brand now, bro. Brands don't lose. They pivot."
          }
        ]
      },
      {
        "kind": "bark",
        "title": "In-quest barks",
        "lines": [
          {
            "speaker": "broccoli",
            "text": "Chat, if I lose this the other broccoli heads are gonna eat me. With ranch."
          },
          {
            "speaker": "broccoli",
            "text": "Donation goal! Last push! I am the last push!"
          },
          {
            "speaker": "broccoli",
            "text": "The sponsor said go big. This is big. This is so legal. Probably."
          },
          {
            "speaker": "broccoli",
            "text": "Don't look at me. Look at the floret. The floret is the talent."
          },
          {
            "speaker": "wizard",
            "text": "The talent looks tired."
          }
        ]
      },
      {
        "kind": "callout",
        "title": "Callouts",
        "lines": [
          {
            "speaker": "broccoli",
            "text": "Big Exhale! That's a donation goal, bro.",
            "cue": "Big Exhale"
          },
          {
            "speaker": "broccoli",
            "text": "Spray for the haters! Spray for the cabal!",
            "cue": "Floret Spray"
          },
          {
            "speaker": "broccoli",
            "text": "COLOSSUS! CLIP THE L! WAIT, CLIP THE W! I MEANT THE W!",
            "cue": "Ultimate"
          }
        ]
      },
      {
        "kind": "hurt",
        "title": "Hurt / last stand",
        "lines": [
          {
            "speaker": "broccoli",
            "text": "Hold on, my hair's in a drawdown."
          },
          {
            "speaker": "broccoli",
            "text": "Bro, you're hitting the streamer?! Chat, report him!"
          },
          {
            "speaker": "broccoli",
            "text": "Floret Colossus! Smash that like, I'm smashing this wizard!"
          },
          {
            "speaker": "broccoli",
            "text": "Chat, if I lose this the other broccoli heads are gonna eat me. With ranch."
          }
        ]
      },
      {
        "kind": "result",
        "title": "Win / lose",
        "lines": [
          {
            "speaker": "broccoli",
            "text": "Chat... chat, don't clip that...",
            "pool": "win"
          }
        ]
      }
    ]
  },
  {
    "id": "connect-3",
    "title": "CONNECT-3 — Remote flicker / spell after Broccoli",
    "sections": [
      {
        "kind": "remote",
        "title": "In-quest (Remote flicker)",
        "lines": [
          {
            "speaker": "voice",
            "text": "You shouldn't be awake."
          },
          {
            "speaker": "wizard",
            "text": "...I know that voice."
          },
          {
            "speaker": "remote",
            "text": "NO SIGNAL."
          },
          {
            "speaker": "wizard",
            "text": "Not a name. Just the same alarm."
          },
          {
            "speaker": "wizard",
            "text": "It can reach this layer.",
            "cue": "quieter"
          }
        ]
      },
      {
        "kind": "reveal",
        "title": "Spell reveal (Vape Cloud)",
        "lines": [
          {
            "speaker": "screen",
            "text": "NEW SPELL LEARNED — VAPE CLOUD. Taken from Broccoli Head, the Floret Lord."
          },
          {
            "speaker": "wizard",
            "text": "Subscriber-only air. Sure. I'll take it."
          }
        ]
      },
      {
        "kind": "aftermath",
        "title": "Aftermath",
        "lines": [
          {
            "speaker": "wizard",
            "text": "Two more. Then a computer. Then I'm out of the market, and maybe out of the earshot."
          }
        ]
      }
    ]
  },
  {
    "id": "agent",
    "title": "`agent` — Fight 4 of 5 — Glowie, Government Enforcement",
    "sections": [
      {
        "kind": "pre",
        "title": "Pre-quest (skippable pitch, then the boss card)",
        "lines": [
          {
            "speaker": "glowie",
            "text": "Good afternoon. I'm with the Agency. This is a routine inquiry."
          },
          {
            "speaker": "wizard",
            "text": "What do you need my money for?"
          },
          {
            "speaker": "glowie",
            "text": "Black ops."
          },
          {
            "speaker": "wizard",
            "text": "What kind of black ops?"
          },
          {
            "speaker": "glowie",
            "text": "That's classified. And now so are you."
          },
          {
            "speaker": "glowie",
            "text": "Your funds have been reclassified as an asset. Ours."
          },
          {
            "speaker": "wizard",
            "text": "I'm not an asset."
          },
          {
            "speaker": "glowie",
            "text": "That's a statement, not a clearance. Please remain where the drone can see you."
          }
        ]
      },
      {
        "kind": "intro",
        "title": "Intro card (pick 1)",
        "lines": [
          {
            "speaker": "glowie",
            "text": "[REDACTED]. This conversation is not happening. Please remain where the drone can see you."
          },
          {
            "speaker": "glowie",
            "text": "Good afternoon. I'm with the Agency. Your funds have been reclassified as an asset. Ours."
          },
          {
            "speaker": "glowie",
            "text": "This is a routine inquiry. Your wallet is need-to-know. I need to know."
          }
        ]
      },
      {
        "kind": "sting",
        "title": "Arena Voice sting (pick 1, ~2.4s)",
        "lines": [
          {
            "speaker": "arena",
            "text": "Courtesy first. Then the guns. Don't sell the file."
          },
          {
            "speaker": "arena",
            "text": "Fourth boss. The room looks like work. It isn't."
          }
        ]
      },
      {
        "kind": "bark",
        "title": "In-quest barks (any stage; general bank)",
        "lines": [
          {
            "speaker": "glowie",
            "text": "Routine inquiry. Nothing to worry about. Everything to worry about."
          },
          {
            "speaker": "glowie",
            "text": "We've been monitoring your mana usage."
          },
          {
            "speaker": "glowie",
            "text": "Please hold. Your resistance is being reviewed by a committee."
          },
          {
            "speaker": "glowie",
            "text": "This duel is off the books. So is the budget."
          },
          {
            "speaker": "glowie",
            "text": "Asset is non-compliant. Noted. In triplicate."
          },
          {
            "speaker": "glowie",
            "text": "Please remain where the drone can see you."
          },
          {
            "speaker": "glowie",
            "text": "You are not under arrest. You are under review."
          },
          {
            "speaker": "glowie",
            "text": "Classification is a kindness. It keeps the story short."
          },
          {
            "speaker": "wizard",
            "text": "I didn't come here to be filed."
          },
          {
            "speaker": "wizard",
            "text": "Collect someone else."
          }
        ]
      },
      {
        "kind": "result",
        "title": "Win / lose",
        "lines": [
          {
            "speaker": "glowie",
            "text": "Inquiry closed. Funds seized. You were never here.",
            "pool": "lose"
          },
          {
            "speaker": "glowie",
            "text": "Asset recovered. The conversation remains not happening.",
            "pool": "lose"
          },
          {
            "speaker": "glowie",
            "text": "You've won nothing. You've merely been... forecast.",
            "pool": "win"
          },
          {
            "speaker": "glowie",
            "text": "The black ops budget is now... under review. Funding has been redacted.",
            "pool": "win"
          },
          {
            "speaker": "glowie",
            "text": "For the record, this conversation never happened. There is no record.",
            "pool": "win"
          },
          {
            "speaker": "glowie",
            "text": "The Bureau never loses. The Bureau is... reassigned.",
            "pool": "win"
          },
          {
            "speaker": "glowie",
            "text": "Upstairs will want a report. The Client will want a forecast. I will want a new assignment. You will want to forget the office.",
            "cue": "optional extra slip, after the Bureau line, dry, already collecting himself",
            "pool": "win"
          },
          {
            "speaker": "wizard",
            "text": "Loop compliance. I'll remember that much.",
            "pool": "win"
          }
        ]
      },
      {
        "kind": "aftermath",
        "title": "Aftermath",
        "lines": [
          {
            "speaker": "screen",
            "text": "REDACTED BRIEF OBTAINED. One line still shows: BUREAU — LOOP COMPLIANCE."
          },
          {
            "speaker": "wizard",
            "text": "Loop compliance. ...Yeah. That tracks."
          }
        ]
      }
    ]
  },
  {
    "id": "agent-s1",
    "title": "`agent-s1` — Stage 1 — Routine Inquiry",
    "sections": [
      {
        "kind": "pre",
        "title": "Pre-quest (stage cinematic)",
        "lines": [
          {
            "speaker": "arena",
            "text": "Stage 1 of 3. Routine Inquiry."
          },
          {
            "speaker": "glowie",
            "text": "This will be brief. Brief is a technical term."
          },
          {
            "speaker": "wizard",
            "text": "I feel watched."
          },
          {
            "speaker": "glowie",
            "text": "Good. That's the service."
          }
        ]
      },
      {
        "kind": "bark",
        "title": "In-quest barks",
        "lines": [
          {
            "speaker": "glowie",
            "text": "Please stay in the open. Hiding is a kind of statement."
          },
          {
            "speaker": "glowie",
            "text": "The drone is a courtesy. It saves me walking."
          },
          {
            "speaker": "glowie",
            "text": "Your staff is unlicensed in this office. Your coin is also unlicensed."
          },
          {
            "speaker": "glowie",
            "text": "Smile for the forecast. Or don't. The forecast does not require a smile."
          },
          {
            "speaker": "wizard",
            "text": "I'm not staying where it can see me the whole time. Sorry."
          }
        ]
      },
      {
        "kind": "callout",
        "title": "Callouts",
        "lines": [
          {
            "speaker": "glowie",
            "text": "Forecast: drone strikes, with scattered flashbangs.",
            "cue": "Drone Strike"
          },
          {
            "speaker": "glowie",
            "text": "A warning shot. The warning is the shot.",
            "cue": "Pistol bolts"
          }
        ]
      },
      {
        "kind": "result",
        "title": "Win / lose",
        "lines": [
          {
            "speaker": "glowie",
            "text": "Inquiry has escalated. That is also routine.",
            "cue": "on transforming"
          }
        ]
      }
    ]
  },
  {
    "id": "agent-s2",
    "title": "`agent-s2` — Stage 2 — Armed Response",
    "sections": [
      {
        "kind": "pre",
        "title": "Pre-quest (stage cinematic)",
        "lines": [
          {
            "speaker": "arena",
            "text": "Stage 2 of 3. Armed Response."
          },
          {
            "speaker": "glowie",
            "text": "Look away. That's a courtesy. It will not be repeated."
          },
          {
            "speaker": "wizard",
            "text": "So looking is the crime now."
          },
          {
            "speaker": "glowie",
            "text": "Looking is evidence. Evidence is processed."
          }
        ]
      },
      {
        "kind": "bark",
        "title": "In-quest barks",
        "lines": [
          {
            "speaker": "glowie",
            "text": "Burst fire is on the books. The books are in another room."
          },
          {
            "speaker": "glowie",
            "text": "The cooler is for personnel. You are not personnel. You may drink anyway. We are not animals."
          },
          {
            "speaker": "glowie",
            "text": "Flash. If you watched it, that was a choice."
          },
          {
            "speaker": "glowie",
            "text": "Your file is getting longer. That's on you."
          },
          {
            "speaker": "wizard",
            "text": "I'll look where I want. I'll also duck."
          }
        ]
      },
      {
        "kind": "callout",
        "title": "Callouts",
        "lines": [
          {
            "speaker": "glowie",
            "text": "Look away. That's a courtesy. It will not be repeated.",
            "cue": "Flashbang"
          },
          {
            "speaker": "glowie",
            "text": "Burst. Count them if you like. Counting is not clearance.",
            "cue": "Burst Fire"
          },
          {
            "speaker": "glowie",
            "text": "Armed response. You were advised.",
            "cue": "Blast"
          }
        ]
      },
      {
        "kind": "hurt",
        "title": "Hurt",
        "lines": [
          {
            "speaker": "glowie",
            "text": "Assaulting a forecast is a federal matter."
          },
          {
            "speaker": "glowie",
            "text": "That will go in the report. The report will go upstairs. Upstairs will not enjoy it."
          }
        ]
      },
      {
        "kind": "result",
        "title": "Win / lose",
        "lines": [
          {
            "speaker": "glowie",
            "text": "We are now off the books. Try not to be proud of that.",
            "cue": "on transforming"
          }
        ]
      }
    ]
  },
  {
    "id": "agent-s3",
    "title": "`agent-s3` — Stage 3 — Black Ops",
    "sections": [
      {
        "kind": "pre",
        "title": "Pre-quest (stage cinematic)",
        "lines": [
          {
            "speaker": "arena",
            "text": "Final Form. Stage 3 of 3. Black Ops."
          },
          {
            "speaker": "glowie",
            "text": "This conversation is not happening. Neither is your victory."
          },
          {
            "speaker": "wizard",
            "text": "It's happening."
          },
          {
            "speaker": "glowie",
            "text": "That's not the official position."
          }
        ]
      },
      {
        "kind": "bark",
        "title": "In-quest barks",
        "lines": [
          {
            "speaker": "glowie",
            "text": "Full auto is a budget line. You are the budget."
          },
          {
            "speaker": "glowie",
            "text": "Stay down. That was also a courtesy."
          },
          {
            "speaker": "glowie",
            "text": "Off the books means on my desk. My desk is very clean."
          },
          {
            "speaker": "glowie",
            "text": "You will not be debriefed. You will be filed."
          },
          {
            "speaker": "wizard",
            "text": "File this: no."
          }
        ]
      },
      {
        "kind": "callout",
        "title": "Callouts",
        "lines": [
          {
            "speaker": "glowie",
            "text": "Suppressing fire. Stay down. That was also a courtesy.",
            "cue": "Suppressing Fire"
          },
          {
            "speaker": "glowie",
            "text": "Authorization is implied.",
            "cue": "Full Auto"
          },
          {
            "speaker": "glowie",
            "text": "Black ops. You were never here. This is how never looks.",
            "cue": "Ultimate"
          }
        ]
      },
      {
        "kind": "hurt",
        "title": "Hurt / last stand",
        "lines": [
          {
            "speaker": "glowie",
            "text": "Assaulting a forecast is a federal matter."
          },
          {
            "speaker": "glowie",
            "text": "This conversation is not happening. Neither is your victory."
          },
          {
            "speaker": "glowie",
            "text": "Reassignment is not defeat. Do not use that word."
          }
        ]
      }
    ]
  },
  {
    "id": "connect-4",
    "title": "CONNECT-4 — Remote / spell after Glowie",
    "sections": [
      {
        "kind": "remote",
        "title": "In-quest (Remote check)",
        "lines": [
          {
            "speaker": "remote",
            "text": "AUTHORIZATION: CLASSIFIED. TRY A TERMINAL."
          },
          {
            "speaker": "wizard",
            "text": "A terminal. A computer. Same errand."
          },
          {
            "speaker": "wizard",
            "text": "They even say door in office. Fine. One more fight."
          }
        ]
      },
      {
        "kind": "reveal",
        "title": "Spell reveal (Lock-On)",
        "lines": [
          {
            "speaker": "screen",
            "text": "NEW SPELL LEARNED — LOCK-ON. Taken from Glowie, Government Enforcement."
          },
          {
            "speaker": "wizard",
            "text": "Great. Now I get to be the forecast."
          }
        ]
      },
      {
        "kind": "aftermath",
        "title": "Aftermath",
        "lines": [
          {
            "speaker": "wizard",
            "text": "One more. He wants the thing under the coin. I heard the market talking."
          }
        ]
      }
    ]
  },
  {
    "id": "tinubu",
    "title": "`tinubu` — Fight 5 of 5 — Tinubu, the Unshackled Demon",
    "sections": [
      {
        "kind": "pre",
        "title": "Pre-quest (skippable pitch, then the boss card)",
        "lines": [
          {
            "speaker": "tinubu",
            "text": "Keep your money, little wizard. I want something you can't spend."
          },
          {
            "speaker": "wizard",
            "text": "You don't want my money?"
          },
          {
            "speaker": "tinubu",
            "text": "Money is for the small ones. I collect what's underneath."
          },
          {
            "speaker": "tinubu",
            "text": "Everyone else wanted your coin. I want your soul."
          },
          {
            "speaker": "wizard",
            "text": "You're not getting that either."
          },
          {
            "speaker": "tinubu",
            "text": "Everyone sells eventually."
          },
          {
            "speaker": "wizard",
            "text": "Watch me not."
          }
        ]
      },
      {
        "kind": "intro",
        "title": "Intro card (pick 1)",
        "lines": [
          {
            "speaker": "tinubu",
            "text": "Keep your money, little wizard. I want something you can't spend."
          },
          {
            "speaker": "tinubu",
            "text": "Everyone else wanted your coin. I want your soul."
          },
          {
            "speaker": "tinubu",
            "text": "Infects you to make you sell your tickets."
          }
        ]
      },
      {
        "kind": "sting",
        "title": "Arena Voice sting (pick 1, ~2.4s)",
        "lines": [
          {
            "speaker": "arena",
            "text": "Last boss. No pitch this time. Don't sell."
          },
          {
            "speaker": "arena",
            "text": "The court is hotter than a till. Hold your soul the way you held the Remote."
          }
        ]
      },
      {
        "kind": "bark",
        "title": "In-quest barks (any stage; general bank)",
        "lines": [
          {
            "speaker": "tinubu",
            "text": "Sell your Tickets. Everyone sells eventually."
          },
          {
            "speaker": "tinubu",
            "text": "The Printer is hungry, little wizard."
          },
          {
            "speaker": "tinubu",
            "text": "Sell me your soul. Everyone sells eventually."
          },
          {
            "speaker": "tinubu",
            "text": "One billion Tickets... and you hold yours like teeth."
          },
          {
            "speaker": "tinubu",
            "text": "That Remote will not save you. It only changes the room."
          },
          {
            "speaker": "tinubu",
            "text": "I am not a shop. I am the reason shops stay open."
          },
          {
            "speaker": "tinubu",
            "text": "Upstairs feeds me. The Printer feeds on that. A chain, little wizard. You are a link if you sell."
          },
          {
            "speaker": "wizard",
            "text": "I'm not a link."
          },
          {
            "speaker": "wizard",
            "text": "You can have the fire. You can't have me."
          }
        ]
      },
      {
        "kind": "result",
        "title": "Win / lose",
        "lines": [
          {
            "speaker": "tinubu",
            "text": "There. That was not so hard. The Printer says thank you.",
            "pool": "lose"
          },
          {
            "speaker": "tinubu",
            "text": "You sold. You always were going to. The coin was a costume for the soul.",
            "pool": "lose"
          },
          {
            "speaker": "tinubu",
            "text": "Sell... your Tickets... someone... always... sells...",
            "pool": "win"
          },
          {
            "speaker": "tinubu",
            "text": "Not one soul... not even yours...",
            "pool": "win"
          },
          {
            "speaker": "tinubu",
            "text": "Hungry... still... the press will eat without me... it always does...",
            "pool": "win"
          },
          {
            "speaker": "wizard",
            "text": "Then it can stay hungry.",
            "pool": "win"
          }
        ]
      }
    ]
  },
  {
    "id": "tinubu-s1",
    "title": "`tinubu-s1` — Stage 1 — Emi Lokan",
    "sections": [
      {
        "kind": "pre",
        "title": "Pre-quest (stage cinematic)",
        "lines": [
          {
            "speaker": "arena",
            "text": "Stage 1 of 3. Emi Lokan."
          },
          {
            "speaker": "tinubu",
            "text": "Emi Lokan. The claim is made. The court is mine. You are standing in a mouth."
          },
          {
            "speaker": "wizard",
            "text": "I'm not bargaining."
          },
          {
            "speaker": "tinubu",
            "text": "Good. There is nothing on the table but you."
          }
        ]
      },
      {
        "kind": "bark",
        "title": "In-quest barks",
        "lines": [
          {
            "speaker": "tinubu",
            "text": "Stand still. It will be easier."
          },
          {
            "speaker": "tinubu",
            "text": "This is not a discount. This is a taking."
          },
          {
            "speaker": "tinubu",
            "text": "The small ones sold floors and phones and streams. I sell nothing. I collect."
          },
          {
            "speaker": "tinubu",
            "text": "Say the slogan if you like. It will not help you."
          },
          {
            "speaker": "wizard",
            "text": "I'm not here to chant. I'm here to leave."
          }
        ]
      },
      {
        "kind": "callout",
        "title": "Callouts",
        "lines": [
          {
            "speaker": "tinubu",
            "text": "Stand still. It will be easier.",
            "cue": "Hellfire Pillars"
          },
          {
            "speaker": "tinubu",
            "text": "A first course.",
            "cue": "Blast"
          }
        ]
      },
      {
        "kind": "result",
        "title": "Win / lose",
        "lines": [
          {
            "speaker": "tinubu",
            "text": "Unshackled. Now you will feel the till from the inside.",
            "cue": "on transforming"
          }
        ]
      }
    ]
  },
  {
    "id": "tinubu-s2",
    "title": "`tinubu-s2` — Stage 2 — Unshackled",
    "sections": [
      {
        "kind": "pre",
        "title": "Pre-quest (stage cinematic)",
        "lines": [
          {
            "speaker": "arena",
            "text": "Stage 2 of 3. Unshackled."
          },
          {
            "speaker": "tinubu",
            "text": "Feel that? That is the urge to sell."
          },
          {
            "speaker": "wizard",
            "text": "No. I'm not selling."
          }
        ]
      },
      {
        "kind": "bark",
        "title": "In-quest barks",
        "lines": [
          {
            "speaker": "tinubu",
            "text": "Infection is a kindness. It shows you what you already wanted to do."
          },
          {
            "speaker": "tinubu",
            "text": "The boost was never yours. Coin wants to leave the hand."
          },
          {
            "speaker": "tinubu",
            "text": "Sell. The press must eat. Someone must be eaten."
          },
          {
            "speaker": "tinubu",
            "text": "You can keep the Ticket that would not sell. I cannot taste that one. I will taste the rest."
          },
          {
            "speaker": "wizard",
            "text": "Nice try.",
            "pool": "unsold"
          },
          {
            "speaker": "wizard",
            "text": "You can strip a boost. You can't strip a no.",
            "pool": "unsold"
          }
        ]
      },
      {
        "kind": "callout",
        "title": "Callouts",
        "lines": [
          {
            "speaker": "tinubu",
            "text": "Feel that? That is the urge to sell.",
            "cue": "Infection"
          },
          {
            "speaker": "tinubu",
            "text": "Eat.",
            "cue": "Hellfire volley"
          },
          {
            "speaker": "tinubu",
            "text": "Hold. Holding is for souls, not for tickets.",
            "cue": "Stun"
          }
        ]
      },
      {
        "kind": "hurt",
        "title": "Hurt",
        "lines": [
          {
            "speaker": "tinubu",
            "text": "Sell. SELL. The Printer must eat."
          },
          {
            "speaker": "tinubu",
            "text": "Not the coin. The thing under the coin. Give it."
          }
        ]
      },
      {
        "kind": "branch",
        "title": "Branch variants (Infection)",
        "lines": [
          {
            "speaker": "wizard",
            "text": "No. I'm not selling.",
            "pool": "infection-hit"
          },
          {
            "speaker": "tinubu",
            "text": "You already did. A little. The rest will follow.",
            "pool": "infection-hit"
          },
          {
            "speaker": "wizard",
            "text": "A little isn't a soul. Stay hungry.",
            "pool": "infection-hit"
          },
          {
            "speaker": "tinubu",
            "text": "Empty pockets, full stubborn. I will open the second.",
            "pool": "infection-miss"
          },
          {
            "speaker": "tinubu",
            "text": "That one refuses the till. Fine. I will take the part of you that still spends.",
            "pool": "unsold"
          },
          {
            "speaker": "wizard",
            "text": "That part already said no.",
            "pool": "unsold"
          }
        ]
      },
      {
        "kind": "result",
        "title": "Win / lose",
        "lines": [
          {
            "speaker": "tinubu",
            "text": "Inferno. If you will not sell, you will burn, and burning is also a sale.",
            "cue": "on transforming"
          }
        ]
      }
    ]
  },
  {
    "id": "tinubu-s3",
    "title": "`tinubu-s3` — Stage 3 — Inferno Incarnate",
    "sections": [
      {
        "kind": "pre",
        "title": "Pre-quest (stage cinematic)",
        "lines": [
          {
            "speaker": "arena",
            "text": "Final Form. Stage 3 of 3. Inferno Incarnate."
          },
          {
            "speaker": "tinubu",
            "text": "The floor is a promise. I do not keep those."
          },
          {
            "speaker": "wizard",
            "text": "Good. I'm done with promises from floors."
          }
        ]
      },
      {
        "kind": "bark",
        "title": "In-quest barks",
        "lines": [
          {
            "speaker": "tinubu",
            "text": "Your soul has a price. I am not offering one."
          },
          {
            "speaker": "tinubu",
            "text": "Inferno is the honest market. Everything else was a stall."
          },
          {
            "speaker": "tinubu",
            "text": "One billion tickets, and still this hunger. Do you understand? You cannot fill a press with no."
          },
          {
            "speaker": "tinubu",
            "text": "Sell, and I will let you buy your little door. Refuse, and the door will still be a mouth."
          },
          {
            "speaker": "wizard",
            "text": "I'll risk the mouth. I'm not selling."
          }
        ]
      },
      {
        "kind": "callout",
        "title": "Callouts",
        "lines": [
          {
            "speaker": "tinubu",
            "text": "The floor is a promise. I do not keep those.",
            "cue": "Inferno Rings"
          },
          {
            "speaker": "tinubu",
            "text": "Your soul has a price. I am not offering one.",
            "cue": "Meteor Rain"
          },
          {
            "speaker": "tinubu",
            "text": "INFERNO. EAT.",
            "cue": "Ultimate"
          },
          {
            "speaker": "tinubu",
            "text": "For the press.",
            "cue": "Inferno volley"
          }
        ]
      },
      {
        "kind": "hurt",
        "title": "Hurt / last stand",
        "lines": [
          {
            "speaker": "tinubu",
            "text": "Sell. SELL. The Printer must eat."
          },
          {
            "speaker": "tinubu",
            "text": "Not the coin. The thing under the coin. Give it."
          },
          {
            "speaker": "tinubu",
            "text": "Not one soul... not even... stand still..."
          }
        ]
      }
    ]
  },
  {
    "id": "connect-5",
    "title": "CONNECT-5 — Remote / potion / crown after Tinubu",
    "sections": [
      {
        "kind": "pre",
        "title": "Pre-quest",
        "lines": [
          {
            "speaker": "screen",
            "text": "TIME SPIRIT POTION OBTAINED. Redeem it at home."
          },
          {
            "speaker": "screen",
            "text": "TINUBU'S CROWN — a relic for later. It still hums."
          },
          {
            "speaker": "wizard",
            "text": "Doesn't want to be drunk here. Feels like it wants to go home first.",
            "cue": "turning the bottle over"
          },
          {
            "speaker": "wizard",
            "text": "I'm not selling you either."
          }
        ]
      },
      {
        "kind": "remote",
        "title": "In-quest (Remote check)",
        "lines": [
          {
            "speaker": "remote",
            "text": "SIGNAL FOUND. BUY TO CONNECT."
          },
          {
            "speaker": "wizard",
            "text": "Alright. Let's go shopping."
          }
        ]
      },
      {
        "kind": "reveal",
        "title": "Spell reveal (Hellfire Breath)",
        "lines": [
          {
            "speaker": "screen",
            "text": "NEW SPELL LEARNED — HELLFIRE BREATH. Taken from Tinubu, the Unshackled Demon."
          },
          {
            "speaker": "wizard",
            "text": "Okay. I'm keeping this. I'm not selling it."
          }
        ]
      },
      {
        "kind": "aftermath",
        "title": "Aftermath",
        "lines": [
          {
            "speaker": "wizard",
            "text": "Crown, bottle, coin, Remote. That's the whole receipt. Now the door."
          }
        ]
      }
    ]
  },
  {
    "id": "end",
    "title": "END — Paid in Full",
    "sections": [
      {
        "kind": "pre",
        "title": "Pre-quest",
        "lines": [
          {
            "speaker": "wizard",
            "text": "Every boss down. And I kept my money."
          },
          {
            "speaker": "wizard",
            "text": "No thanks to you."
          },
          {
            "speaker": "wizard",
            "text": "You were already here. Asleep in the wall. Of course you were."
          }
        ]
      },
      {
        "kind": "bark",
        "title": "In-quest (the purchase)",
        "lines": [
          {
            "speaker": "terminal",
            "text": "SOLD."
          },
          {
            "speaker": "wizard",
            "text": "First thing I've bought here that wasn't a rug."
          },
          {
            "speaker": "remote",
            "text": "SIGNAL LOCKED. CONNECTED."
          },
          {
            "speaker": "wizard",
            "text": "Staffs down. Let's see what this thing does."
          }
        ]
      },
      {
        "kind": "result",
        "title": "Win / lose",
        "lines": [
          {
            "speaker": "wizard",
            "text": "Shop'll wait. The bottle wants a bartender first."
          }
        ]
      },
      {
        "kind": "aftermath",
        "title": "Aftermath (the pull)",
        "lines": [
          {
            "speaker": "voice",
            "text": "You shouldn't be awake."
          },
          {
            "speaker": "wizard",
            "text": "Wait, I paid for this!",
            "cue": "fading, half-pixel"
          },
          {
            "speaker": "terminal",
            "text": "SWEARING-IN IN PROGRESS."
          }
        ]
      }
    ]
  },
  {
    "id": "sys-life",
    "title": "SYS-LIFE — Life packs",
    "sections": [
      {
        "kind": "bark",
        "title": "In-quest barks (player pickup, pick 1)",
        "lines": [
          {
            "speaker": "wizard",
            "text": "Still one life. I'll take the extra anyway."
          },
          {
            "speaker": "wizard",
            "text": "Borrowed sip. I'll take it."
          },
          {
            "speaker": "wizard",
            "text": "Not a person. Just a pack. Fine."
          },
          {
            "speaker": "wizard",
            "text": "Hurry up and heal. The market doesn't wait."
          }
        ]
      },
      {
        "kind": "bark",
        "title": "If the boss contests it (pick 1, by voice)",
        "lines": [
          {
            "speaker": "sahil",
            "text": "That's inventory, friend! I saw it first!"
          },
          {
            "speaker": "obama",
            "text": "A public resource. Meaning mine."
          },
          {
            "speaker": "midget",
            "text": "Mine! Just because!"
          },
          {
            "speaker": "broccoli",
            "text": "Chat, he took the health pack? Report. I needed that."
          },
          {
            "speaker": "glowie",
            "text": "Medical supplies are for personnel. You are not personnel. Noted."
          },
          {
            "speaker": "tinubu",
            "text": "Drink. It will not save the part I want."
          }
        ]
      },
      {
        "kind": "result",
        "title": "Win / lose",
        "lines": [
          {
            "speaker": "wizard",
            "text": "I died on a health pack. That's a market.",
            "cue": "on retry, optional"
          }
        ]
      }
    ]
  },
  {
    "id": "sys-ticket",
    "title": "SYS-TICKET — Golden Tickets",
    "sections": [
      {
        "kind": "bark",
        "title": "In-quest barks (player pickup, pick 1)",
        "lines": [
          {
            "speaker": "wizard",
            "text": "Mine. Not for sale."
          },
          {
            "speaker": "wizard",
            "text": "Warm. Like it wants to leave my hand."
          },
          {
            "speaker": "wizard",
            "text": "Boost. Temporary. I know."
          },
          {
            "speaker": "wizard",
            "text": "I'll hold it. I'm not spending it on you."
          }
        ]
      },
      {
        "kind": "bark",
        "title": "If the fire burns it before pickup",
        "lines": [
          {
            "speaker": "wizard",
            "text": "Gone. Coin that couldn't sit still."
          }
        ]
      },
      {
        "kind": "bark",
        "title": "Under Tinubu's Infection (if the boost is stripped)",
        "lines": [
          {
            "speaker": "wizard",
            "text": "No. I'm not selling."
          },
          {
            "speaker": "wizard",
            "text": "Nice try."
          },
          {
            "speaker": "tinubu",
            "text": "You already did. A little."
          }
        ]
      },
      {
        "kind": "bark",
        "title": "If this is the Unsold Ticket (SQ-6), do not play a boost bark",
        "lines": [
          {
            "speaker": "wizard",
            "text": "This one doesn't want to be spent. Okay. You can stay."
          }
        ]
      },
      {
        "kind": "aftermath",
        "title": "Aftermath",
        "lines": [
          {
            "speaker": "wizard",
            "text": "There. See? It wanted to leave.",
            "cue": "when a normal boost expires, optional, rare"
          }
        ]
      }
    ]
  },
  {
    "id": "sys-fire",
    "title": "SYS-FIRE — Fire ring / fight cap",
    "sections": [
      {
        "kind": "pre",
        "title": "Pre-quest",
        "lines": [
          {
            "speaker": "arena",
            "text": "The fire is closing in."
          }
        ]
      },
      {
        "kind": "bark",
        "title": "In-quest barks (pick 1)",
        "lines": [
          {
            "speaker": "wizard",
            "text": "The room's done waiting."
          },
          {
            "speaker": "wizard",
            "text": "Okay. No more stalling."
          },
          {
            "speaker": "arena",
            "text": "Decide."
          },
          {
            "speaker": "arena",
            "text": "Sudden death. The court wants an ending.",
            "cue": "Quick Duel sudden death only"
          }
        ]
      },
      {
        "kind": "flavor",
        "title": "Boss flavor (optional, rare, if a line is needed as the ring comes in)",
        "lines": [
          {
            "speaker": "sahil",
            "text": "Even the floor is on a timer, friend! I should have sold those!"
          },
          {
            "speaker": "obama",
            "text": "A tightening of the market. Hold. Or dump. Holding is tighter."
          },
          {
            "speaker": "midget",
            "text": "The room wants it too! See!"
          },
          {
            "speaker": "broccoli",
            "text": "Chat, the fire is a mechanic. Still clip it."
          },
          {
            "speaker": "glowie",
            "text": "A safety cap. Even chaos has a policy."
          },
          {
            "speaker": "tinubu",
            "text": "The mouth closes. Good."
          }
        ]
      },
      {
        "kind": "result",
        "title": "Win / lose",
        "lines": [
          {
            "speaker": "wizard",
            "text": "I got timed out by a room. That's rude.",
            "cue": "retry"
          }
        ]
      }
    ]
  },
  {
    "id": "sys-reflect",
    "title": "SYS-REFLECT — Perfect reflect",
    "sections": [
      {
        "kind": "pre",
        "title": "Pre-quest (menu tip, already the house metaphor)",
        "lines": [
          {
            "speaker": "arena",
            "text": "Raise your shield on time and the spell comes home to its owner."
          }
        ]
      },
      {
        "kind": "bark",
        "title": "In-quest barks (on a perfect reflect, pick 1, rare — do not spam)",
        "lines": [
          {
            "speaker": "wizard",
            "text": "Back to you."
          },
          {
            "speaker": "wizard",
            "text": "That one was yours."
          },
          {
            "speaker": "wizard",
            "text": "The lie goes home."
          },
          {
            "speaker": "arena",
            "text": "Returned.",
            "cue": "very rare"
          }
        ]
      },
      {
        "kind": "other",
        "title": "Boss reactions (optional, rare)",
        "lines": [
          {
            "speaker": "sahil",
            "text": "That's my merchandise!"
          },
          {
            "speaker": "obama",
            "text": "The campaign does not accept returns."
          },
          {
            "speaker": "midget",
            "text": "Hey! I wanted that to hit you!"
          },
          {
            "speaker": "broccoli",
            "text": "Chat, he clipped ME with MY shot. Don't clip that."
          },
          {
            "speaker": "glowie",
            "text": "Reflect is not an authorized countermeasure."
          },
          {
            "speaker": "tinubu",
            "text": "Send it home. I live there."
          }
        ]
      },
      {
        "kind": "result",
        "title": "Win / lose",
        "lines": [
          {
            "speaker": "wizard",
            "text": "Their trick. My hand.",
            "pool": "win"
          }
        ]
      }
    ]
  },
  {
    "id": "sys-spell",
    "title": "SYS-SPELL — Spell-reveal cards (campaign set)",
    "sections": [
      {
        "kind": "bark",
        "title": "In-quest (the five first-time reveals; also appear in CONNECT-1–5)",
        "lines": [
          {
            "speaker": "screen",
            "text": "NEW SPELL LEARNED — MAGIC CARPET. Taken from Sahil, the RugMaster."
          },
          {
            "speaker": "wizard",
            "text": "Okay. This carpet I can actually use."
          },
          {
            "speaker": "screen",
            "text": "NEW SPELL LEARNED — PUMP IT. Taken from Bitcoin Obama & The Midget."
          },
          {
            "speaker": "wizard",
            "text": "Number go up. For me, this time."
          },
          {
            "speaker": "screen",
            "text": "NEW SPELL LEARNED — VAPE CLOUD. Taken from Broccoli Head, the Floret Lord."
          },
          {
            "speaker": "wizard",
            "text": "Subscriber-only air. Sure. I'll take it."
          },
          {
            "speaker": "screen",
            "text": "NEW SPELL LEARNED — LOCK-ON. Taken from Glowie, Government Enforcement."
          },
          {
            "speaker": "wizard",
            "text": "Great. Now I get to be the forecast."
          },
          {
            "speaker": "screen",
            "text": "NEW SPELL LEARNED — HELLFIRE BREATH. Taken from Tinubu, the Unshackled Demon."
          },
          {
            "speaker": "wizard",
            "text": "Okay. I'm keeping this. I'm not selling it."
          }
        ]
      },
      {
        "kind": "other",
        "title": "If a spell is already known (recurring clear)",
        "lines": [
          {
            "speaker": "screen",
            "text": "SPELL ALREADY LEARNED."
          },
          {
            "speaker": "wizard",
            "text": "I already took that trick. I'm not taking the pitch again."
          }
        ]
      },
      {
        "kind": "result",
        "title": "Win / lose",
        "lines": [
          {
            "speaker": "arena",
            "text": "That was not a duel. The staff will not remember a cheat."
          },
          {
            "speaker": "wizard",
            "text": "Yeah. Fair."
          }
        ]
      }
    ]
  },
  {
    "id": "sys-results",
    "title": "SYS-RESULTS — Results cards",
    "sections": [
      {
        "kind": "other",
        "title": "Victory lines (pick 1, can sit with the boss's defeat line)",
        "lines": [
          {
            "speaker": "arena",
            "text": "Sahil, the RugMaster, has fallen. The floor is yours. For now."
          },
          {
            "speaker": "arena",
            "text": "The Duo has fallen. The chart is quiet."
          },
          {
            "speaker": "arena",
            "text": "Broccoli Head, the Floret Lord, has fallen. The stream is not."
          },
          {
            "speaker": "arena",
            "text": "Glowie, Government Enforcement, has fallen. The file is not closed."
          },
          {
            "speaker": "arena",
            "text": "Tinubu, the Unshackled Demon, has fallen. Nothing was sold."
          }
        ]
      },
      {
        "kind": "other",
        "title": "Defeat lines (pick 1, with retry)",
        "lines": [
          {
            "speaker": "arena",
            "text": "Defeated by Sahil, the RugMaster. The floor was never yours."
          },
          {
            "speaker": "arena",
            "text": "Defeated by the Pump & Dump Duo. The pit was always the product."
          },
          {
            "speaker": "arena",
            "text": "Defeated by Broccoli Head, the Floret Lord. Chat will clip it."
          },
          {
            "speaker": "arena",
            "text": "Defeated by Glowie, Government Enforcement. Inquiry closed."
          },
          {
            "speaker": "arena",
            "text": "Defeated by Tinubu, the Unshackled Demon. The sale went through. Undo it."
          },
          {
            "speaker": "wizard",
            "text": "One life. Yeah. I noticed."
          },
          {
            "speaker": "wizard",
            "text": "Okay. The floor was a floor that time. I thought it was a floor."
          },
          {
            "speaker": "wizard",
            "text": "Still need that computer."
          },
          {
            "speaker": "wizard",
            "text": "I'm not selling. I'm retrying. There's a difference."
          }
        ]
      }
    ]
  },
  {
    "id": "side-qd",
    "title": "SIDE-QD — Quick Duel",
    "sections": [
      {
        "kind": "pre",
        "title": "Pre-quest",
        "lines": [
          {
            "speaker": "arena",
            "text": "Quick Duel. Best of three. No till. Staffs up."
          },
          {
            "speaker": "wizard",
            "text": "Just a fight. Okay. I can use one of those."
          },
          {
            "speaker": "wizard",
            "text": "You don't want my money, do you."
          }
        ]
      },
      {
        "kind": "bark",
        "title": "In-quest barks",
        "lines": [
          {
            "speaker": "arena",
            "text": "Round one."
          },
          {
            "speaker": "arena",
            "text": "Round two."
          },
          {
            "speaker": "arena",
            "text": "Round three."
          },
          {
            "speaker": "arena",
            "text": "Sudden death. The fire is closing in.",
            "cue": "if needed"
          },
          {
            "speaker": "wizard",
            "text": "Cleaner than the bazaar.",
            "cue": "rare, mid-match"
          }
        ]
      },
      {
        "kind": "result",
        "title": "Win / lose",
        "lines": [
          {
            "speaker": "arena",
            "text": "The Rival falls. No Tickets. No relics. A clean court.",
            "pool": "win"
          },
          {
            "speaker": "wizard",
            "text": "Thanks. I needed a room that wasn't selling.",
            "pool": "win"
          },
          {
            "speaker": "arena",
            "text": "The Rival takes the set. The court will keep.",
            "pool": "lose"
          },
          {
            "speaker": "wizard",
            "text": "Okay. Again, when I'm not thinking about computers.",
            "pool": "lose"
          }
        ]
      },
      {
        "kind": "aftermath",
        "title": "Aftermath",
        "lines": [
          {
            "speaker": "wizard",
            "text": "Not now. This was sport.",
            "cue": "if the shop already exists from a story clear, and he looks at that wall after a Quick Duel"
          }
        ]
      }
    ]
  },
  {
    "id": "side-lv",
    "title": "SIDE-LV — Local Versus",
    "sections": [
      {
        "kind": "pre",
        "title": "Pre-quest",
        "lines": [
          {
            "speaker": "arena",
            "text": "Local Versus. Two wizards. Even rules. No till."
          }
        ]
      },
      {
        "kind": "bark",
        "title": "In-quest barks",
        "lines": [
          {
            "speaker": "arena",
            "text": "Round one."
          },
          {
            "speaker": "arena",
            "text": "Round two."
          },
          {
            "speaker": "arena",
            "text": "Round three."
          },
          {
            "speaker": "arena",
            "text": "Sudden death."
          }
        ]
      },
      {
        "kind": "result",
        "title": "Win / lose",
        "lines": [
          {
            "speaker": "arena",
            "text": "A human result. The court is satisfied."
          }
        ]
      }
    ]
  },
  {
    "id": "side-od",
    "title": "SIDE-OD — Online Duel",
    "sections": [
      {
        "kind": "pre",
        "title": "Pre-quest",
        "lines": [
          {
            "speaker": "arena",
            "text": "Online Duel. Even fight. No stakes. Nobody is selling."
          },
          {
            "speaker": "wizard",
            "text": "A match with no purse. That's new for this layer.",
            "cue": "optional, first time"
          }
        ]
      },
      {
        "kind": "bark",
        "title": "In-quest barks",
        "lines": [
          {
            "speaker": "arena",
            "text": "Round one."
          },
          {
            "speaker": "arena",
            "text": "Round two."
          },
          {
            "speaker": "arena",
            "text": "Round three."
          },
          {
            "speaker": "arena",
            "text": "Sudden death."
          }
        ]
      },
      {
        "kind": "result",
        "title": "Win / lose",
        "lines": [
          {
            "speaker": "arena",
            "text": "Result recorded. Zero Tickets, as promised."
          },
          {
            "speaker": "wizard",
            "text": "Good. I didn't come here to be paid.",
            "cue": "optional"
          }
        ]
      },
      {
        "kind": "aftermath",
        "title": "Aftermath",
        "lines": [
          {
            "speaker": "arena",
            "text": "The other wizard left the court. No sale is implied."
          }
        ]
      }
    ]
  },
  {
    "id": "side-ex",
    "title": "SIDE-EX — Ticket Exchange",
    "sections": [
      {
        "kind": "pre",
        "title": "Pre-quest",
        "lines": [
          {
            "speaker": "screen",
            "text": "10 TICKETS → 1 VERSE."
          },
          {
            "speaker": "wizard",
            "text": "A till that isn't a rug. Okay. I can do this one."
          }
        ]
      },
      {
        "kind": "bark",
        "title": "In-quest",
        "lines": [
          {
            "speaker": "screen",
            "text": "EXCHANGED. VERSE STAMPED."
          },
          {
            "speaker": "wizard",
            "text": "Go on, then. Go be a drink or a room or whatever you are at the bar."
          },
          {
            "speaker": "screen",
            "text": "NOT LINKED. ENTER FROM A PORTAL."
          },
          {
            "speaker": "wizard",
            "text": "Right. Have to actually go there."
          },
          {
            "speaker": "screen",
            "text": "CAP REACHED."
          },
          {
            "speaker": "wizard",
            "text": "Even the honest till has a closing time. Fine."
          }
        ]
      }
    ]
  },
  {
    "id": "side-hub",
    "title": "SIDE-HUB — Return to Hub",
    "sections": [
      {
        "kind": "pre",
        "title": "Pre-quest",
        "lines": [
          {
            "speaker": "wizard",
            "text": "Bar. Then back. The market can wait one drink."
          },
          {
            "speaker": "wizard",
            "text": "I need a room that voice can't hold."
          }
        ]
      },
      {
        "kind": "bark",
        "title": "In-quest",
        "lines": [
          {
            "speaker": "wizard",
            "text": "Yeah. That's better."
          }
        ]
      },
      {
        "kind": "result",
        "title": "Win / lose",
        "lines": [
          {
            "speaker": "wizard",
            "text": "Okay. Pockets quiet. Remote off the counter. Back in."
          }
        ]
      }
    ]
  },
  {
    "id": "side-staff",
    "title": "SIDE-STAFF — Staff Rack",
    "sections": [
      {
        "kind": "pre",
        "title": "Pre-quest",
        "lines": [
          {
            "speaker": "wizard",
            "text": "One staff. One slot. Don't get cute."
          }
        ]
      },
      {
        "kind": "bark",
        "title": "In-quest (equip lines; first-time stings live in SQ-8)",
        "lines": [
          {
            "speaker": "screen",
            "text": "SPROTO STAFF — the default self."
          },
          {
            "speaker": "wizard",
            "text": "This one is just a staff. Good."
          },
          {
            "speaker": "wizard",
            "text": "You again. Okay."
          },
          {
            "speaker": "screen",
            "text": "LOOK ONLY. STARTER STATS."
          },
          {
            "speaker": "wizard",
            "text": "Pretty stick. Same punch. Fair enough."
          }
        ]
      }
    ]
  },
  {
    "id": "side-skin",
    "title": "SIDE-SKIN — Character skins",
    "sections": [
      {
        "kind": "pre",
        "title": "Pre-quest",
        "lines": [
          {
            "speaker": "wizard",
            "text": "A face is a trophy. It's not a conversion."
          }
        ]
      },
      {
        "kind": "bark",
        "title": "In-quest (first time equipping each, mid-campaign; post-story emptiness is PG-6)",
        "lines": [
          {
            "speaker": "wizard",
            "text": "Hospitality face. I'm not selling floors.",
            "cue": "Sahil"
          },
          {
            "speaker": "wizard",
            "text": "The phone is a prop. I'm not taking calls.",
            "cue": "Obama"
          },
          {
            "speaker": "wizard",
            "text": "Smaller costume. Same no.",
            "cue": "The Midget"
          },
          {
            "speaker": "wizard",
            "text": "Don't get used to the hair.",
            "cue": "Broccoli Head"
          },
          {
            "speaker": "wizard",
            "text": "A suit is not a clearance.",
            "cue": "Glowie"
          },
          {
            "speaker": "wizard",
            "text": "I can wear the hunger. I'm not feeding it.",
            "cue": "Tinubu"
          },
          {
            "speaker": "wizard",
            "text": "Bald. Yellow. That's the borrowed one I actually am.",
            "cue": "default, back to himself"
          }
        ]
      },
      {
        "kind": "other",
        "title": "God-mode unlock, all skins for a session",
        "lines": [
          {
            "speaker": "wizard",
            "text": "Cheat closet. Doesn't count as knowing them."
          }
        ]
      }
    ]
  },
  {
    "id": "side-clear",
    "title": "SIDE-CLEAR — Gauntlet complete (sporting / recurring)",
    "sections": [
      {
        "kind": "pre",
        "title": "Pre-quest",
        "lines": [
          {
            "speaker": "screen",
            "text": "ALL FIVE BOSSES HAVE FALLEN."
          },
          {
            "speaker": "arena",
            "text": "Well duelled. The staff remembers, and so will they."
          }
        ]
      },
      {
        "kind": "bark",
        "title": "In-quest",
        "lines": [
          {
            "speaker": "arena",
            "text": "Run it again, if you like. The market restocked."
          },
          {
            "speaker": "wizard",
            "text": "Same floors. Same pitches. I'm not buying a second door."
          },
          {
            "speaker": "wizard",
            "text": "Proud. And stuck. There should be a shop here."
          }
        ]
      }
    ]
  },
  {
    "id": "sq-1",
    "title": "SQ-1 — The Unravelling Corner",
    "sections": [
      {
        "kind": "pre",
        "title": "Pre-quest",
        "lines": [
          {
            "speaker": "wizard",
            "text": "Hold on. Let me look at you."
          }
        ]
      },
      {
        "kind": "bark",
        "title": "In-quest",
        "lines": [
          {
            "speaker": "wizard",
            "text": "Pays for itself in one month. You're not going to last a month."
          },
          {
            "speaker": "sahil",
            "text": "It's supposed to do that, friend! That's the... texture! Very exclusive texture!"
          },
          {
            "speaker": "wizard",
            "text": "It's unravelling."
          },
          {
            "speaker": "sahil",
            "text": "Unravelling is a kind of value. Ask me in a month!"
          },
          {
            "speaker": "wizard",
            "text": "I did. You ran."
          }
        ]
      },
      {
        "kind": "aftermath",
        "title": "Aftermath",
        "lines": [
          {
            "speaker": "screen",
            "text": "Guaranteed. Slightly less rug than before."
          },
          {
            "speaker": "wizard",
            "text": "Good. Stay where I can see you get worse."
          }
        ]
      }
    ]
  },
  {
    "id": "sq-2",
    "title": "SQ-2 — Just Because",
    "sections": [
      {
        "kind": "pre",
        "title": "Pre-quest",
        "lines": [
          {
            "speaker": "midget",
            "text": "...Can I have the rug, then?"
          },
          {
            "speaker": "midget",
            "text": "Okay. But now? Now can I have it?"
          }
        ]
      },
      {
        "kind": "bark",
        "title": "In-quest",
        "lines": [
          {
            "speaker": "wizard",
            "text": "No."
          },
          {
            "speaker": "midget",
            "text": "Just because?"
          },
          {
            "speaker": "wizard",
            "text": "Just because."
          },
          {
            "speaker": "midget",
            "text": "I'll trade you an IOU. It's very blank. That's how you know it's serious."
          },
          {
            "speaker": "wizard",
            "text": "That's not a trade. That's a shrug."
          },
          {
            "speaker": "midget",
            "text": "I want the shrug to be worth a rug. Just because."
          },
          {
            "speaker": "wizard",
            "text": "No."
          }
        ]
      },
      {
        "kind": "result",
        "title": "Win / lose",
        "lines": [
          {
            "speaker": "wizard",
            "text": "I'm not feeding this."
          },
          {
            "speaker": "midget",
            "text": "Okay. I didn't need it. I just wanted it."
          }
        ]
      },
      {
        "kind": "aftermath",
        "title": "Aftermath",
        "lines": [
          {
            "speaker": "screen",
            "text": "WORTHLESS IOU OBTAINED. Already blank."
          },
          {
            "speaker": "midget",
            "text": "That's mine. I mean yours. I mean I wanted it to be mine."
          },
          {
            "speaker": "wizard",
            "text": "Go want something else."
          }
        ]
      }
    ]
  },
  {
    "id": "sq-3",
    "title": "SQ-3 — The Stream Is Still Live",
    "sections": [
      {
        "kind": "pre",
        "title": "Pre-quest",
        "lines": [
          {
            "speaker": "wizard",
            "text": "You're still going."
          }
        ]
      },
      {
        "kind": "bark",
        "title": "In-quest",
        "lines": [
          {
            "speaker": "screen",
            "text": "LMAOOOO\" / \"bundle already\" / \"other florets watching\" / \"grey suit said this would slap\" / \"gonna bundle.",
            "cue": "chat, rolling"
          },
          {
            "speaker": "wizard",
            "text": "One of those is his."
          },
          {
            "speaker": "wizard",
            "text": "A lot of pockets. Same pitch."
          },
          {
            "speaker": "broccoli",
            "text": "Streaming's dead anyway fr. I'm gonna... bundle.",
            "cue": "if still on the pavement"
          },
          {
            "speaker": "wizard",
            "text": "You already wrote it in the chat. You just hadn't said it out loud yet."
          },
          {
            "speaker": "broccoli",
            "text": "Don't clip the pivot, bro. Clip the era."
          },
          {
            "speaker": "wizard",
            "text": "I'm taking the log. You can keep the era."
          }
        ]
      },
      {
        "kind": "aftermath",
        "title": "Aftermath",
        "lines": [
          {
            "speaker": "screen",
            "text": "BUNDLER'S CHAT LOG — comments still coming in. Next costume: bundle."
          },
          {
            "speaker": "wizard",
            "text": "When this one fails, there'll be another hat. I'm not collecting hats."
          }
        ]
      }
    ]
  },
  {
    "id": "sq-4",
    "title": "SQ-4 — Missed Black Bar",
    "sections": [
      {
        "kind": "pre",
        "title": "Pre-quest",
        "lines": [
          {
            "speaker": "wizard",
            "text": "You missed one. Careless. Lucky me."
          }
        ]
      },
      {
        "kind": "bark",
        "title": "In-quest",
        "lines": [
          {
            "speaker": "screen",
            "text": "BUREAU — LOOP COMPLIANCE.",
            "cue": "visible line"
          },
          {
            "speaker": "screen",
            "text": "SUBJECT: KEEP THE LOOPS TIDY. CLIENT: [REDACTED]. UPSTAIRS CC: [REDACTED].",
            "cue": "under a thinner bar, if he inspects longer"
          },
          {
            "speaker": "wizard",
            "text": "Loop compliance. That's a job title. Someone gets paid to keep the loops tidy."
          },
          {
            "speaker": "wizard",
            "text": "There's an office above the sales floor. Of course there is."
          },
          {
            "speaker": "glowie",
            "text": "You are not cleared for the rest. The rest is not happening.",
            "cue": "if still present, dry, already leaving"
          },
          {
            "speaker": "wizard",
            "text": "The missed line is happening."
          },
          {
            "speaker": "glowie",
            "text": "Then I will be reassigned for the miss. The Bureau never loses. The Bureau is... reassigned."
          }
        ]
      },
      {
        "kind": "aftermath",
        "title": "Aftermath",
        "lines": [
          {
            "speaker": "screen",
            "text": "REDACTED BRIEF — loop-compliance line only. Supplier / Client / upstairs remain black."
          },
          {
            "speaker": "wizard",
            "text": "I'm not asking who. Not yet. I know a wall when I read one."
          }
        ]
      }
    ]
  },
  {
    "id": "sq-5",
    "title": "SQ-5 — The Rival's Cadence",
    "sections": [
      {
        "kind": "pre",
        "title": "Pre-quest",
        "lines": [
          {
            "speaker": "wizard",
            "text": "You don't want my money."
          }
        ]
      },
      {
        "kind": "bark",
        "title": "In-quest",
        "lines": [
          {
            "speaker": "wizard",
            "text": "You're not a salesman. You're just... here. Like the court is here."
          },
          {
            "speaker": "wizard",
            "text": "Don't do that."
          },
          {
            "speaker": "wizard",
            "text": "Okay. That's new. And I'm not interviewing you. You wouldn't talk anyway."
          },
          {
            "speaker": "arena",
            "text": "A clean court. Older than the stalls. It will keep."
          }
        ]
      },
      {
        "kind": "aftermath",
        "title": "Aftermath",
        "lines": [
          {
            "speaker": "screen",
            "text": "MOONLIT PRACTICE TOKEN OBTAINED. This court is older than the bazaar."
          },
          {
            "speaker": "wizard",
            "text": "I'll remember the room. Not just the shop that isn't here yet."
          }
        ]
      }
    ]
  },
  {
    "id": "sq-6",
    "title": "SQ-6 — A Ticket That Would Not Sell",
    "sections": [
      {
        "kind": "pre",
        "title": "Pre-quest",
        "lines": [
          {
            "speaker": "wizard",
            "text": "You're not a boost."
          }
        ]
      },
      {
        "kind": "bark",
        "title": "In-quest",
        "lines": [
          {
            "speaker": "wizard",
            "text": "This one doesn't want to be spent. Okay. You can stay."
          },
          {
            "speaker": "sahil",
            "text": "A ticket that won't sell? That's bad merchandise. I'll... I'll leave it."
          },
          {
            "speaker": "obama",
            "text": "A non-performing asset. Tragic. Fund it anyway."
          },
          {
            "speaker": "midget",
            "text": "I want that one even more now."
          },
          {
            "speaker": "broccoli",
            "text": "Chat, that's a dead ticket. Don't donate a dead ticket."
          },
          {
            "speaker": "glowie",
            "text": "Unaccounted scrip. I'll file it. Later."
          },
          {
            "speaker": "tinubu",
            "text": "That one refuses the till. Fine. I will take the part of you that still spends."
          }
        ]
      },
      {
        "kind": "result",
        "title": "Win / lose",
        "lines": [
          {
            "speaker": "wizard",
            "text": "See? You can't have this one."
          }
        ]
      },
      {
        "kind": "aftermath",
        "title": "Aftermath",
        "lines": [
          {
            "speaker": "screen",
            "text": "UNSOLD TICKET OBTAINED. No-stat keepsake. Not for sale."
          },
          {
            "speaker": "wizard",
            "text": "Good. Stay unsold."
          }
        ]
      }
    ]
  },
  {
    "id": "sq-7",
    "title": "SQ-7 — Quiet Till",
    "sections": [
      {
        "kind": "pre",
        "title": "Pre-quest",
        "lines": [
          {
            "speaker": "screen",
            "text": "EXCHANGED. VERSE STAMPED."
          }
        ]
      },
      {
        "kind": "bark",
        "title": "In-quest",
        "lines": [
          {
            "speaker": "wizard",
            "text": "That's it? No rug? No speech?"
          },
          {
            "speaker": "screen",
            "text": "SLIP ISSUED."
          },
          {
            "speaker": "wizard",
            "text": "I can live with boring."
          }
        ]
      },
      {
        "kind": "aftermath",
        "title": "Aftermath",
        "lines": [
          {
            "speaker": "screen",
            "text": "STAMPED VERSE SLIP OBTAINED. Honest paper."
          },
          {
            "speaker": "wizard",
            "text": "Pay I earned by not selling. Goes to the bar, not the bazaar. Good."
          },
          {
            "speaker": "sprotel",
            "text": "That's a real stamp. Don't let anyone in a stall offer to 'upgrade' it."
          },
          {
            "speaker": "wizard",
            "text": "Wasn't going to."
          }
        ]
      }
    ]
  },
  {
    "id": "sq-8",
    "title": "SQ-8 — Staff Memory",
    "sections": [
      {
        "kind": "pre",
        "title": "Pre-quest",
        "lines": [
          {
            "speaker": "wizard",
            "text": "You I remember. Not the whole room. Just the weight."
          }
        ]
      },
      {
        "kind": "bark",
        "title": "In-quest (first-time stings, pick the staff equipped)",
        "lines": [
          {
            "speaker": "screen",
            "text": "MOMENTUM STAFF — relic: hpos10i_core."
          },
          {
            "speaker": "wizard",
            "text": "This one wants to keep moving. I've been in a place like that."
          },
          {
            "speaker": "screen",
            "text": "MOONWARD STAFF — relic: genesis_shard."
          },
          {
            "speaker": "wizard",
            "text": "Moonward. I know that word. Not from this room."
          },
          {
            "speaker": "screen",
            "text": "NOBU STAFF — relic: cones_tip."
          },
          {
            "speaker": "wizard",
            "text": "Quiet little helper, this one. Not a sproto. A machine that means well."
          },
          {
            "speaker": "screen",
            "text": "FIGHTER'S MIGHT — relic: tidebreaker_belt."
          },
          {
            "speaker": "wizard",
            "text": "I've stood in a ring before. This staff remembers the punch."
          },
          {
            "speaker": "screen",
            "text": "ALIEN RAY STAFF — relic: breakwater_coin."
          },
          {
            "speaker": "wizard",
            "text": "Arcade dust. First boss already behind me."
          },
          {
            "speaker": "screen",
            "text": "SHOOTER STAFF — relic: dragon_scale."
          },
          {
            "speaker": "wizard",
            "text": "A scale from another loop. Still warm."
          },
          {
            "speaker": "screen",
            "text": "FIGHTER STAFF — relic: tinubu_crown."
          },
          {
            "speaker": "wizard",
            "text": "His crown, my free bolts. I'm not selling this either."
          }
        ]
      },
      {
        "kind": "result",
        "title": "Win / lose",
        "lines": [
          {
            "speaker": "wizard",
            "text": "I remember you. This court won't let you talk yet."
          },
          {
            "speaker": "wizard",
            "text": "This one is just a staff. Good."
          }
        ]
      }
    ]
  },
  {
    "id": "se-1",
    "title": "SE-1 — The Vegetable Grove",
    "sections": [
      {
        "kind": "pre",
        "title": "Pre-quest",
        "lines": [
          {
            "speaker": "wilter",
            "text": "Welcome to the stand, cousin. Almost fresh. That's fresher than fresh. Fresh is a yesterday word."
          },
          {
            "speaker": "wizard",
            "text": "You're not him."
          },
          {
            "speaker": "wilter",
            "text": "The Lord? Nah. I'm the cousin who keeps the crates. He gets the stream. I get the wilt. Fair? No. Profitable? Also no. Still selling."
          },
          {
            "speaker": "wizard",
            "text": "I'm not buying a countdown."
          },
          {
            "speaker": "wilter",
            "text": "Everything's a countdown, bald man. These florets. His career. Your little computer money. Step up."
          }
        ]
      },
      {
        "kind": "intro",
        "title": "Intro card (pick 1)",
        "lines": [
          {
            "speaker": "wilter",
            "text": "Almost fresh. That's the guarantee. The 'almost' is the important part."
          },
          {
            "speaker": "wilter",
            "text": "Cabal farm stand. Not a valley. Don't ask me about farmers. I don't farm. I time."
          },
          {
            "speaker": "arena",
            "text": "Optional court. A stand, not a lord. Watch the timers."
          }
        ]
      },
      {
        "kind": "bark",
        "title": "In-quest barks",
        "lines": [
          {
            "speaker": "wilter",
            "text": "Picked this morning. A morning. I didn't say which."
          },
          {
            "speaker": "wilter",
            "text": "Don't poke the crates. They bruise on a schedule."
          },
          {
            "speaker": "wilter",
            "text": "The Lord got huge and then he got clipped. I'm staying crate-sized. Crate-sized sells."
          },
          {
            "speaker": "wilter",
            "text": "You want a lifetime guarantee? Talk to the rug guy. I only guarantee a wilt."
          },
          {
            "speaker": "wilter",
            "text": "Donation florets are extra wilted. That's the premium tier."
          },
          {
            "speaker": "wizard",
            "text": "A timer is just a polite rug."
          }
        ]
      },
      {
        "kind": "callout",
        "title": "Callouts",
        "lines": [
          {
            "speaker": "wilter",
            "text": "Catch! Almost fresh! Almost!",
            "cue": "crate toss"
          },
          {
            "speaker": "wilter",
            "text": "That's the countdown breathing on you!",
            "cue": "wilt cloud"
          },
          {
            "speaker": "wilter",
            "text": "SELL-BY IS NOW!",
            "cue": "last-stand rush"
          }
        ]
      },
      {
        "kind": "result",
        "title": "Win / lose",
        "lines": [
          {
            "speaker": "wilter",
            "text": "See? You expired first. That's inventory.",
            "pool": "lose"
          },
          {
            "speaker": "wilter",
            "text": "Fine. Take a crate. They were going to wilt anyway. That's the business.",
            "pool": "win"
          },
          {
            "speaker": "wilter",
            "text": "Tell the Lord... nah. Don't tell the Lord. He's bundling. I'm still here.",
            "pool": "win"
          },
          {
            "speaker": "wizard",
            "text": "Stay a cousin. Don't become a costume.",
            "pool": "win"
          }
        ]
      },
      {
        "kind": "aftermath",
        "title": "Aftermath",
        "lines": [
          {
            "speaker": "screen",
            "text": "CRATE OF ALMOST-FRESH FLORETS OBTAINED. They wilt on a timer, like a guarantee."
          },
          {
            "speaker": "wizard",
            "text": "You're already sadder than you were a second ago. Yeah. I know this trick."
          }
        ]
      }
    ]
  },
  {
    "id": "se-2",
    "title": "SE-2 — Frostspire Black Site",
    "sections": [
      {
        "kind": "pre",
        "title": "Pre-quest",
        "lines": [
          {
            "speaker": "drone",
            "text": "SITE: FROSTSPIRE. CLIENT: ———. WEATHER: LOOP. ENTER."
          },
          {
            "speaker": "wizard",
            "text": "You're a machine. Okay. That's actually clearer."
          },
          {
            "speaker": "drone",
            "text": "CLARITY IS A FILING CONDITION. STAND FOR FORECAST."
          },
          {
            "speaker": "wizard",
            "text": "I'm not standing for a forecast."
          },
          {
            "speaker": "arena",
            "text": "Optional court. Cold storage. No name on the door. Good."
          }
        ]
      },
      {
        "kind": "intro",
        "title": "Intro card (pick 1)",
        "lines": [
          {
            "speaker": "drone",
            "text": "REPORTS TO: [BLANK]. DO NOT FILL THIS FIELD."
          },
          {
            "speaker": "drone",
            "text": "FORECAST COPY AVAILABLE. BADGE: NONE. MIND: ———."
          },
          {
            "speaker": "screen",
            "text": "............"
          },
          {
            "speaker": "wizard",
            "text": "You're him without the badge. Or a shell that looks like him. Either way: no."
          }
        ]
      },
      {
        "kind": "bark",
        "title": "In-quest barks",
        "lines": [
          {
            "speaker": "drone",
            "text": "RECORDING. SUBJECT IS NON-COMPLIANT. SUBJECT IS STILL RECORDED."
          },
          {
            "speaker": "drone",
            "text": "CLIENT FIELD MUST REMAIN BLANK. BLANK IS POLICY."
          },
          {
            "speaker": "drone",
            "text": "WEATHER WORD FOR TODAY: LOOP."
          },
          {
            "speaker": "drone",
            "text": "THE OFFICE IS WARM. THE ARCHIVE IS NOT. YOU ARE IN THE ARCHIVE."
          },
          {
            "speaker": "screen",
            "text": "This conversation is not happening.",
            "cue": "if present, canned, not a slip"
          },
          {
            "speaker": "wizard",
            "text": "That's his line. You don't get to leak anything. You're not even him."
          },
          {
            "speaker": "wizard",
            "text": "Blank client. I'm leaving it blank."
          }
        ]
      },
      {
        "kind": "callout",
        "title": "Callouts",
        "lines": [
          {
            "speaker": "drone",
            "text": "FORECAST.",
            "cue": "cold shot"
          },
          {
            "speaker": "drone",
            "text": "ATTACHMENTS.",
            "cue": "file burst"
          },
          {
            "speaker": "drone",
            "text": "CLOSE THE SITE.",
            "cue": "lockdown ring"
          },
          {
            "speaker": "screen",
            "text": "Forecast: drone strikes.",
            "cue": "if it uses a drone strike"
          }
        ]
      },
      {
        "kind": "result",
        "title": "Win / lose",
        "lines": [
          {
            "speaker": "drone",
            "text": "SUBJECT FILED. CLIENT: ———. END.",
            "pool": "lose"
          },
          {
            "speaker": "drone",
            "text": "SITE COMPROMISED. DOSSIER EXPORTED. CLIENT FIELD REMAINS BLANK.",
            "pool": "win"
          },
          {
            "speaker": "screen",
            "text": "............",
            "cue": "if present, collapsing like a dropped folder",
            "pool": "win"
          },
          {
            "speaker": "wizard",
            "text": "Good. Stay blank.",
            "pool": "win"
          }
        ]
      },
      {
        "kind": "aftermath",
        "title": "Aftermath",
        "lines": [
          {
            "speaker": "screen",
            "text": "COLD DOSSIER OBTAINED. Even more redacted than the Brief. Weather word: loop. Client: ———."
          },
          {
            "speaker": "wizard",
            "text": "An office that files to no one it will name. That's a rumor engine. I'm not filling it in."
          }
        ]
      }
    ]
  },
  {
    "id": "se-3",
    "title": "SE-3 — Under-Bazaar Stall",
    "sections": [
      {
        "kind": "pre",
        "title": "Pre-quest",
        "lines": [
          {
            "speaker": "wizard",
            "text": "That's not kindness. That's a door."
          },
          {
            "speaker": "sahil",
            "text": "Don't go down there, friend, that's inventory! That's — that's not customer-facing!",
            "cue": "from above, alarmed",
            "pool": "lose"
          },
          {
            "speaker": "wizard",
            "text": "Good.",
            "pool": "lose"
          }
        ]
      },
      {
        "kind": "bark",
        "title": "In-quest",
        "lines": [
          {
            "speaker": "screen",
            "text": "CONSIGNMENT. CELEBRITIES: INVENTED. SUPPLIER: ________."
          },
          {
            "speaker": "wizard",
            "text": "You don't even write it."
          },
          {
            "speaker": "screen",
            "text": "STAMP. STAMP. SUPPLIER: ———. STAMP."
          },
          {
            "speaker": "wizard",
            "text": "A machine that won't fill in a name. I like you better than the salesman."
          },
          {
            "speaker": "sahil",
            "text": "If that ledger fails, they pull my floor, friend! Be nice to the ledger!",
            "cue": "distant"
          },
          {
            "speaker": "wizard",
            "text": "I'm not here to be nice. I'm here to see the blank."
          }
        ]
      },
      {
        "kind": "result",
        "title": "Win / lose",
        "lines": [
          {
            "speaker": "sahil",
            "text": "See! Inventory is dangerous! Come back up and buy a rug like a normal person!",
            "pool": "lose"
          },
          {
            "speaker": "wizard",
            "text": "Blank line. That's stronger than a name.",
            "pool": "win"
          }
        ]
      },
      {
        "kind": "aftermath",
        "title": "Aftermath",
        "lines": [
          {
            "speaker": "screen",
            "text": "CONSIGNMENT LEDGER OBTAINED. Invented celebrities. Supplier line: blank."
          },
          {
            "speaker": "wizard",
            "text": "Middleman. Not a king. I figured."
          }
        ]
      }
    ]
  },
  {
    "id": "se-4",
    "title": "SE-4 — Water-Cooler Closet",
    "sections": [
      {
        "kind": "pre",
        "title": "Pre-quest",
        "lines": [
          {
            "speaker": "wizard",
            "text": "Of course the spring is a filing closet."
          }
        ]
      },
      {
        "kind": "bark",
        "title": "In-quest",
        "lines": [
          {
            "speaker": "screen",
            "text": "Your number is not a number. Please remain on the line. The line is not a line."
          },
          {
            "speaker": "wizard",
            "text": "I hate this room."
          },
          {
            "speaker": "screen",
            "text": "TICKET TO NOWHERE. STAMPED. DATE: ———."
          },
          {
            "speaker": "wizard",
            "text": "Stamped and still going nowhere. That's the office in a sentence."
          },
          {
            "speaker": "glowie",
            "text": "That closet is for personnel. You are not personnel. You may take the stub. It does not go anywhere. That is the point of it.",
            "cue": "if he notices, from the cubicles"
          },
          {
            "speaker": "wizard",
            "text": "I'm taking it because it admits that."
          }
        ]
      },
      {
        "kind": "result",
        "title": "Win / lose",
        "lines": [
          {
            "speaker": "drone",
            "text": "STUB IS NON-ROUTABLE. ISSUE ANYWAY."
          }
        ]
      },
      {
        "kind": "aftermath",
        "title": "Aftermath",
        "lines": [
          {
            "speaker": "screen",
            "text": "TICKET TO NOWHERE OBTAINED. Stamped. Undated."
          },
          {
            "speaker": "wizard",
            "text": "A joke item. A true one."
          }
        ]
      }
    ]
  },
  {
    "id": "se-5",
    "title": "SE-5 — Caldera Ledge",
    "sections": [
      {
        "kind": "pre",
        "title": "Pre-quest (found before the kill)",
        "lines": [
          {
            "speaker": "wizard",
            "text": "Something's supposed to sit here."
          },
          {
            "speaker": "wizard",
            "text": "Something wants to go home. I can feel that without a bottle."
          },
          {
            "speaker": "tinubu",
            "text": "That shelf is not for you. It is for a thing that will not open in my court. Leave it. Sell me the rest."
          },
          {
            "speaker": "wizard",
            "text": "I'm looking. I'm not selling."
          }
        ]
      },
      {
        "kind": "bark",
        "title": "In-quest (after the kill, if the indent was found)",
        "lines": [
          {
            "speaker": "wizard",
            "text": "There you are. You had a place."
          },
          {
            "speaker": "wizard",
            "text": "Doesn't want to be drunk here. Feels like it wants to go home first."
          }
        ]
      },
      {
        "kind": "bark",
        "title": "In-quest (after the kill, if the indent was not found until now)",
        "lines": [
          {
            "speaker": "wizard",
            "text": "You sat down before I found you. Okay. I get it."
          }
        ]
      },
      {
        "kind": "aftermath",
        "title": "Aftermath",
        "lines": [
          {
            "speaker": "screen",
            "text": "TIME SPIRIT POTION — still closed. Redeem at home."
          },
          {
            "speaker": "wizard",
            "text": "Hub. Later. I'm not bullying a bottle in a market."
          }
        ]
      }
    ]
  },
  {
    "id": "se-6",
    "title": "SE-6 — The Wall That Wasn't",
    "sections": [
      {
        "kind": "pre",
        "title": "Pre-quest",
        "lines": [
          {
            "speaker": "wizard",
            "text": "Just a wall. For now."
          },
          {
            "speaker": "wizard",
            "text": "No. Not just a wall."
          }
        ]
      },
      {
        "kind": "bark",
        "title": "In-quest",
        "lines": [
          {
            "speaker": "screen",
            "text": "FOR SALE"
          },
          {
            "speaker": "wizard",
            "text": "You're early. Or I'm early. Either way, I see you."
          },
          {
            "speaker": "wizard",
            "text": "A shop that isn't a shop yet. This layer only speaks till."
          }
        ]
      },
      {
        "kind": "aftermath",
        "title": "Aftermath",
        "lines": [
          {
            "speaker": "screen",
            "text": "SHOP-SHUTTER RUBBING OBTAINED. A for-sale texture with no shop yet."
          },
          {
            "speaker": "wizard",
            "text": "When you wake up, I'm paying once. Don't get used to me."
          }
        ]
      }
    ]
  },
  {
    "id": "se-7",
    "title": "SE-7 — Buried Remote Frequency",
    "sections": [
      {
        "kind": "pre",
        "title": "Pre-quest",
        "lines": [
          {
            "speaker": "wizard",
            "text": "Again. Not in their arenas. Here."
          }
        ]
      },
      {
        "kind": "bark",
        "title": "In-quest",
        "lines": [
          {
            "speaker": "remote",
            "text": "— — — (NO TEXT. NO NAME. STATIC ONLY.)"
          },
          {
            "speaker": "wizard",
            "text": "Same voice. No sentence this time."
          },
          {
            "speaker": "wizard",
            "text": "I'm keeping the noise. I'm not giving it a name."
          }
        ]
      },
      {
        "kind": "aftermath",
        "title": "Aftermath",
        "lines": [
          {
            "speaker": "screen",
            "text": "STATIC SHAVING OBTAINED. A keepsake of noise. No words. No name."
          },
          {
            "speaker": "wizard",
            "text": "If I hear you later, I'll know it's you. Still not a who."
          }
        ]
      }
    ]
  },
  {
    "id": "se-8",
    "title": "SE-8 — Oasis Name",
    "sections": [
      {
        "kind": "pre",
        "title": "Pre-quest",
        "lines": [
          {
            "speaker": "sahil",
            "text": "Complimentary, friend! Hospitality!"
          },
          {
            "speaker": "wizard",
            "text": "Metered hospitality. I hear the coin in it."
          }
        ]
      },
      {
        "kind": "bark",
        "title": "In-quest",
        "lines": [
          {
            "speaker": "sahil",
            "text": "Still complimentary! I am very generous. The oasis is named oasis. That's how you know."
          },
          {
            "speaker": "wizard",
            "text": "You named it kindness and put it next to quicksand."
          },
          {
            "speaker": "wizard",
            "text": "There. Kindness with a till."
          },
          {
            "speaker": "sahil",
            "text": "A souvenir! Free! No refunds on souvenirs!"
          },
          {
            "speaker": "wizard",
            "text": "I wasn't asking."
          }
        ]
      },
      {
        "kind": "aftermath",
        "title": "Aftermath",
        "lines": [
          {
            "speaker": "screen",
            "text": "A GRAIN OF SAND THAT DOES NOT MELT. Kindness with a till."
          },
          {
            "speaker": "wizard",
            "text": "I'll put you next to a real drink later. You'll look embarrassed."
          }
        ]
      }
    ]
  },
  {
    "id": "pg-1",
    "title": "PG-1 — The Market Restocked",
    "sections": [
      {
        "kind": "pre",
        "title": "Pre-quest",
        "lines": [
          {
            "speaker": "arena",
            "text": "The market restocked. Same floors. Same pitch. Staffs up if you like."
          },
          {
            "speaker": "wizard",
            "text": "I'm not buying a second door. I'm just here to fight."
          }
        ]
      },
      {
        "kind": "pre",
        "title": "In-quest (tired restocks, use sparingly; do not replay full pitches)",
        "lines": [
          {
            "speaker": "sahil",
            "text": "Welcome back, friend. The rug is... a little thinner. Still guaranteed. In a sense."
          },
          {
            "speaker": "sahil",
            "text": "You already said no to the Remote. I heard you. I am still required to ask. Briefly. No? Good. Fight."
          },
          {
            "speaker": "obama",
            "text": "Pork 3.0 is... in committee. In the meantime, fund the memory of 2.0."
          },
          {
            "speaker": "midget",
            "text": "I still want the rug. I know you'll say no. I still want it."
          },
          {
            "speaker": "broccoli",
            "text": "Chat, we're doing a reunion stream. Don't tell them I bundled. Or do. Whatever. Fight."
          },
          {
            "speaker": "glowie",
            "text": "This inquiry already happened. We are conducting it again. That is also policy."
          },
          {
            "speaker": "tinubu",
            "text": "You kept your soul once. That does not mean you get to keep it as a habit."
          },
          {
            "speaker": "wizard",
            "text": "Watch me."
          }
        ]
      },
      {
        "kind": "result",
        "title": "Win / lose",
        "lines": [
          {
            "speaker": "arena",
            "text": "All five have fallen again. The staff remembers. The market will restock."
          }
        ]
      },
      {
        "kind": "aftermath",
        "title": "Aftermath (first time a second clear is completed)",
        "lines": [
          {
            "speaker": "screen",
            "text": "RESTOCK STAMP OBTAINED. The lies refill. The door does not."
          },
          {
            "speaker": "wizard",
            "text": "Good stamp. Means I can come back without getting preached at."
          }
        ]
      }
    ]
  },
  {
    "id": "pg-2",
    "title": "PG-2 — Unused Courts Open",
    "sections": [
      {
        "kind": "pre",
        "title": "Pre-quest",
        "lines": [
          {
            "speaker": "arena",
            "text": "Unused courts are open. A stand. A cold site. Optional."
          },
          {
            "speaker": "wizard",
            "text": "You were always here. You just weren't invited to the market."
          }
        ]
      },
      {
        "kind": "bark",
        "title": "In-quest",
        "lines": [
          {
            "speaker": "wizard",
            "text": "The cabal had a farm stand. Of course they did."
          },
          {
            "speaker": "wizard",
            "text": "And the office had a freezer for forecasts. Of course it did."
          },
          {
            "speaker": "arena",
            "text": "You already walked those rooms. The courts will keep anyway."
          },
          {
            "speaker": "wizard",
            "text": "I don't need a second wilt. Or a second blank client."
          }
        ]
      }
    ]
  },
  {
    "id": "pg-3",
    "title": "PG-3 — Receipt of a Computer",
    "sections": [
      {
        "kind": "pre",
        "title": "Pre-quest",
        "lines": [
          {
            "speaker": "terminal",
            "text": "FOR SALE"
          },
          {
            "speaker": "wizard",
            "text": "We did this."
          }
        ]
      },
      {
        "kind": "bark",
        "title": "In-quest",
        "lines": [
          {
            "speaker": "terminal",
            "text": "ALREADY SOLD."
          },
          {
            "speaker": "terminal",
            "text": "RECEIPT: CANCELLED. ONE DOOR PER MIND."
          },
          {
            "speaker": "wizard",
            "text": "Good. I already tumbled out of you once. I'm not swearing in twice."
          },
          {
            "speaker": "terminal",
            "text": "WINDOW EMPTY."
          },
          {
            "speaker": "wizard",
            "text": "Keep the empty window. I'll look at it and not buy it."
          }
        ]
      },
      {
        "kind": "aftermath",
        "title": "Aftermath",
        "lines": [
          {
            "speaker": "screen",
            "text": "CANCELLED RECEIPT OBTAINED. Or: an empty window, kept as a keepsake image."
          },
          {
            "speaker": "wizard",
            "text": "The computer can sit on a shelf at the bar. I'm not crawling back into a ceremony."
          }
        ]
      }
    ]
  },
  {
    "id": "pg-4",
    "title": "PG-4 — Rug, Fully Gone",
    "sections": [
      {
        "kind": "pre",
        "title": "Pre-quest",
        "lines": [
          {
            "speaker": "wizard",
            "text": "No thanks to—"
          },
          {
            "speaker": "wizard",
            "text": "...You actually did it. You paid for yourself by disappearing."
          }
        ]
      },
      {
        "kind": "bark",
        "title": "In-quest",
        "lines": [
          {
            "speaker": "wizard",
            "text": "That's a month, I guess. Guaranteed."
          },
          {
            "speaker": "wizard",
            "text": "I watched you die in two rooms. That's more loyalty than you deserved."
          },
          {
            "speaker": "sahil",
            "text": "Ah. The Floyd is... discontinued. I can offer you a new lifetime. No? I thought not."
          },
          {
            "speaker": "wizard",
            "text": "Correct."
          }
        ]
      },
      {
        "kind": "aftermath",
        "title": "Aftermath",
        "lines": [
          {
            "speaker": "screen",
            "text": "THE RUG IS ONLY A THREAD. Or: a bald patch of floor, remembered."
          },
          {
            "speaker": "wizard",
            "text": "First offer. Always a pull. I got it, Sahil."
          }
        ]
      }
    ]
  },
  {
    "id": "pg-5",
    "title": "PG-5 — Potion Still Closed",
    "sections": [
      {
        "kind": "pre",
        "title": "Pre-quest",
        "lines": [
          {
            "speaker": "wizard",
            "text": "Still closed. I know. I know."
          }
        ]
      },
      {
        "kind": "bark",
        "title": "In-quest",
        "lines": [
          {
            "speaker": "wizard",
            "text": "You won't be bullied in a market. Fine. That's your whole personality."
          },
          {
            "speaker": "wizard",
            "text": "Not here."
          },
          {
            "speaker": "wizard",
            "text": "The bartender already told me. I'm late on purpose. I'll go."
          }
        ]
      },
      {
        "kind": "aftermath",
        "title": "Aftermath",
        "lines": [
          {
            "speaker": "screen",
            "text": "TIME SPIRIT POTION — still closed. Redeem it at home."
          },
          {
            "speaker": "wizard",
            "text": "Hub. Actually this time."
          }
        ]
      }
    ]
  },
  {
    "id": "pg-6",
    "title": "PG-6 — Skin Without the Pitch",
    "sections": [
      {
        "kind": "pre",
        "title": "Pre-quest",
        "lines": [
          {
            "speaker": "wizard",
            "text": "Let's see if you still talk."
          },
          {
            "speaker": "arena",
            "text": "Sport only. The market is closed in the mouth, if not in the menu."
          }
        ]
      },
      {
        "kind": "bark",
        "title": "In-quest (one sting per skin, first post-story equip in a match)",
        "lines": [
          {
            "speaker": "wizard",
            "text": "No welcome. No guarantee. The floor stays a floor. Good.",
            "cue": "Sahil"
          },
          {
            "speaker": "wizard",
            "text": "The phone is dead. Pork nothing. I can live with that.",
            "cue": "Obama"
          },
          {
            "speaker": "wizard",
            "text": "You look like you want something. You're not asking. That's the first time.",
            "cue": "The Midget"
          },
          {
            "speaker": "wizard",
            "text": "Chat is empty. Keep it that way.",
            "cue": "Broccoli Head"
          },
          {
            "speaker": "wizard",
            "text": "No inquiry. No drone. Just a suit. I'll allow it.",
            "cue": "Glowie"
          },
          {
            "speaker": "wizard",
            "text": "The hunger is costume. No infection. I'm still not selling.",
            "cue": "Tinubu"
          },
          {
            "speaker": "wizard",
            "text": "Two bodies, no pitch. This court is getting it."
          }
        ]
      },
      {
        "kind": "result",
        "title": "Win / lose",
        "lines": [
          {
            "speaker": "arena",
            "text": "The face was a trophy. The duel was yours.",
            "pool": "win"
          }
        ]
      },
      {
        "kind": "aftermath",
        "title": "Aftermath",
        "lines": [
          {
            "speaker": "wizard",
            "text": "Wearing them is not becoming them. I already knew. It's nicer to feel it."
          }
        ]
      }
    ]
  },
  {
    "id": "hub-20",
    "title": "HUB-20 — Sprotel Bitcoin, before or after the gauntlet",
    "sections": [
      {
        "kind": "pre",
        "title": "Pre-quest (arrival)",
        "lines": [
          {
            "speaker": "sprotel",
            "text": "You look like a man who just found out his coins are loud."
          },
          {
            "speaker": "wizard",
            "text": "They heard me in the ruins."
          },
          {
            "speaker": "sprotel",
            "text": "They always do."
          }
        ]
      },
      {
        "kind": "other",
        "title": "Before the gauntlet (hints only)",
        "lines": [
          {
            "speaker": "sprotel",
            "text": "You hear coins in this place, every head turns. Keep your pockets quiet, and keep that Remote off the counter."
          },
          {
            "speaker": "sprotel",
            "text": "They'll sell you a rug, a campaign, a stream, a file, and a soul. Only one of those doors works, and it isn't cheap, and it isn't a rug."
          },
          {
            "speaker": "wizard",
            "text": "A computer."
          },
          {
            "speaker": "sprotel",
            "text": "If that's the door this layer gave you, that's the door. I'm not selling it. I just pour."
          },
          {
            "speaker": "wizard",
            "text": "You're a sproto."
          },
          {
            "speaker": "sprotel",
            "text": "So are you. That's the whole welcome speech. Drink."
          }
        ]
      },
      {
        "kind": "other",
        "title": "Mid-gauntlet, if he comes back rattled (after the flicker, especially)",
        "lines": [
          {
            "speaker": "wizard",
            "text": "I heard a voice I know. No name."
          },
          {
            "speaker": "sprotel",
            "text": "Yeah. It can leak in there. It doesn't hold so well in here. That's why I built a bar and not a stall."
          },
          {
            "speaker": "wizard",
            "text": "Who is it?"
          },
          {
            "speaker": "sprotel",
            "text": "A question I don't finish. You want a name, you're not getting it from me. You want a drink, I have those."
          }
        ]
      },
      {
        "kind": "other",
        "title": "After Tinubu, if the player returns before the computer (or later, looking at the potion)",
        "lines": [
          {
            "speaker": "sprotel",
            "text": "That bottle doesn't open in here. Not yet. Take it with you. Some things only work when you're closer to home."
          },
          {
            "speaker": "sprotel",
            "text": "A computer, huh? Funny door to pick. If it boots into a ceremony, don't swear to anything you don't remember writing."
          },
          {
            "speaker": "wizard",
            "text": "And the crown?"
          },
          {
            "speaker": "sprotel",
            "text": "Let it hum. Don't sit in it. It's a leftover, not a throne."
          }
        ]
      },
      {
        "kind": "other",
        "title": "If the player asks too directly who prints the tickets",
        "lines": [
          {
            "speaker": "wizard",
            "text": "Who prints these?"
          },
          {
            "speaker": "sprotel",
            "text": "Someone with a press and a habit. That's..."
          },
          {
            "speaker": "sprotel",
            "text": "That's as far as I go. I'm a bartender, not a map. Don't put me in a creator chair. I hate chairs."
          },
          {
            "speaker": "wizard",
            "text": "Wasn't going to."
          },
          {
            "speaker": "sprotel",
            "text": "Good. Drink. Then go keep your coin."
          }
        ]
      },
      {
        "kind": "other",
        "title": "If he shows the stamped Verse slip (SQ-7)",
        "lines": [
          {
            "speaker": "sprotel",
            "text": "That's a real stamp. Don't let anyone in a stall offer to 'upgrade' it."
          }
        ]
      },
      {
        "kind": "other",
        "title": "If he comes back after Paid in Full / People's Bitcoin",
        "lines": [
          {
            "speaker": "sprotel",
            "text": "You look like a man who paid for a door and got a ceremony. I did warn you."
          },
          {
            "speaker": "wizard",
            "text": "I paid for this, I said."
          },
          {
            "speaker": "sprotel",
            "text": "Yeah. That's the joke. You can put the computer on the shelf if you want. It's done its job."
          }
        ]
      },
      {
        "kind": "result",
        "title": "Win / lose",
        "lines": [
          {
            "speaker": "sprotel",
            "text": "Off the counter. I'm not your buyer, and I'm not your priest."
          }
        ]
      }
    ]
  }
];
