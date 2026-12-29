/**
 * Creates the "Client Onboarding: Foundation Questionnaire" Google Form.
 * How to use: go to https://script.google.com → New project → paste this file → Run "createFoundationForm"
 * → approve permissions. The form's edit and live links are printed in the execution log.
 * Generated from intake/questionnaire.json by scripts/build-questionnaire.ts. Do not edit by hand.
 */
function createFoundationForm() {
  var form = FormApp.create("Client Onboarding: Foundation Questionnaire");
  form.setDescription("This form helps us build your foundation: your micro-niche, positioning, customer avatar, offer, ads, landing page and video scripts. The more detail and the more honest you are, the stronger your foundation will be. There are no wrong answers. Write the way you speak; voice notes transcribed into the answers are fine. It takes about 45-60 minutes in total, across 4 parts. If you are signed in to Google, your progress is saved as you go. Please answer in detail. For very long material (chats, testimonials, documents), share a Google Drive link.");
  form.setCollectEmail(false);
  form.setAllowResponseEdits(true);
  form.setProgressBar(true);
  var item;

  // 1. The basics
  form.addSectionHeaderItem().setTitle("1. The basics").setHelpText("So we know who you are and how to reach you.");
  form.addTextItem().setTitle("Your full name").setRequired(true);
  form.addTextItem().setTitle("Email address").setRequired(true).setValidation(FormApp.createTextValidation().requireTextIsEmail().build());
  form.addTextItem().setTitle("WhatsApp number (with country code)").setRequired(true);
  form.addTextItem().setTitle("Your brand or business name (if any)").setRequired(false);
  form.addParagraphTextItem().setTitle("Links to your website, Instagram, YouTube, LinkedIn and any other profiles").setRequired(false);
  form.addTextItem().setTitle("Which city and country are you based in?").setRequired(true);
  item = form.addMultipleChoiceItem().setTitle("Which broad field do you work in?").setRequired(true);
  item.setChoiceValues(["Health & fitness","Business / sales / marketing","Career / skills / education","Relationships / dating / marriage","Mindset / life coaching / spirituality","Money / investing / finance","Parenting / family","Other"]).showOtherOption(true);

  // 2. Your story
  form.addPageBreakItem().setTitle("2. Your story").setHelpText("Your story is the raw material for your positioning, your 'About' section and your videos. Give us the real version, including the low points.");
  form.addParagraphTextItem().setTitle("Tell us your background. What did you do before this, and how did you end up doing what you do today?").setRequired(true);
  form.addParagraphTextItem().setTitle("Was there a turning point or personal transformation that led you here? Describe the moment, what was going on, and what changed.").setRequired(true);
  form.addParagraphTextItem().setTitle("Why do you do this work? What would you do it for even if the money were the same elsewhere?").setRequired(true);
  form.addParagraphTextItem().setTitle("Credentials, certifications, qualifications, awards or media features (list them all, even small ones)").setRequired(false);
  form.addTextItem().setTitle("How many years have you been doing this work (paid or unpaid)?").setRequired(true);
  form.addTextItem().setTitle("Roughly how many people or businesses have you helped so far?").setRequired(true);
  form.addParagraphTextItem().setTitle("What unusual mix of skills, experiences or access do you have that most people in your field don't? (e.g. ex-doctor turned fitness coach, ex-banker turned sales coach, grew up in a business family)").setRequired(false);

  // 3. Your business today
  form.addPageBreakItem().setTitle("3. Your business today").setHelpText("Where your business stands right now. Rough numbers are fine.");
  form.addParagraphTextItem().setTitle("What exactly do you sell today? Describe each programme or service, what's included, how long it lasts, and the price.").setRequired(true);
  item = form.addCheckboxItem().setTitle("How do you deliver it today? (tick all that apply)").setRequired(true);
  item.setChoiceValues(["1:1 calls","Group calls / cohorts","Recorded course","WhatsApp / chat support","Done-for-you service","In-person sessions","Community","Other"]).showOtherOption(true);
  item = form.addMultipleChoiceItem().setTitle("Average monthly revenue over the last 3 months").setRequired(true);
  item.setChoiceValues(["Not making money yet","Under ₹50,000","₹50,000 – ₹2 lakh","₹2 lakh – ₹5 lakh","₹5 lakh – ₹10 lakh","₹10 lakh – ₹25 lakh","Above ₹25 lakh"]);
  form.addTextItem().setTitle("How many new clients do you sign in a typical month?").setRequired(true);
  item = form.addCheckboxItem().setTitle("Where do your clients come from today? (tick all that apply)").setRequired(true);
  item.setChoiceValues(["Referrals / word of mouth","Instagram organic","YouTube","LinkedIn","Meta ads","Google ads","Webinars / workshops","Cold outreach / DMs","Marketplace or platform","Other"]).showOtherOption(true);
  form.addParagraphTextItem().setTitle("What monthly revenue do you want to reach in the next 12 months, and why that number?").setRequired(true);
  form.addParagraphTextItem().setTitle("How many clients can you serve at the same time without quality dropping? Do you have a team?").setRequired(true);

  // 4. Your niche, positioning and offer today
  form.addPageBreakItem().setTitle("4. Your niche, positioning and offer today").setHelpText("Be completely honest here. We use this to understand how clear your current direction is, so we know whether to sharpen it or rebuild it with you.");
  form.addParagraphTextItem().setTitle("In one sentence: who do you help, and what result do you get them?").setRequired(true);
  item = form.addMultipleChoiceItem().setTitle("Which statement describes you best?").setRequired(true);
  item.setChoiceValues(["I know exactly who I serve and I turn away people outside that","I have a niche, but I still take most people who come to me","I work with anyone who comes to me; I'm not sure what to focus on"]);
  form.addScaleItem().setTitle("How confident are you that your current niche is the right one?").setRequired(true).setBounds(1, 10).setLabels("Not at all", "Completely");
  item = form.addMultipleChoiceItem().setTitle("If someone outside your niche wanted to pay you tomorrow, would you take them?").setRequired(true);
  item.setChoiceValues(["No, never","Sometimes, depends on the person","Yes, almost always"]);
  item = form.addMultipleChoiceItem().setTitle("Of your last 10 clients, how many fit the description in your one-sentence answer above?").setRequired(true);
  item.setChoiceValues(["0-2","3-5","6-8","9-10","I don't have 10 clients yet"]);
  form.addParagraphTextItem().setTitle("A prospect is comparing you with 5 other coaches. In their words, what makes you different from the other 5?").setRequired(true);
  form.addParagraphTextItem().setTitle("Do you have a named method, framework or process? If yes, what is it called and what are its steps? If no, describe how you actually get clients their result.").setRequired(true);
  form.addParagraphTextItem().setTitle("How is your offer different from what others in your field sell (format, guarantee, pricing model, duration, delivery)? If it isn't, say so.").setRequired(true);
  item = form.addMultipleChoiceItem().setTitle("How many competitors can you name who say almost exactly what you say?").setRequired(true);
  item.setChoiceValues(["None","1-3","4-10","More than 10","I haven't looked"]);

  // 5. Finding your micro-niche
  form.addPageBreakItem().setTitle("5. Finding your micro-niche").setHelpText("We will research many possible niches for you and score each on passion, mastery, problem severity, awareness, competition and paying capacity. Your answers here tell us your passion and mastery.");
  form.addParagraphTextItem().setTitle("List every specific problem you have helped people solve (be specific: 'lost 12 kg after pregnancy' not 'weight loss'). The more the better.").setRequired(true);
  form.addParagraphTextItem().setTitle("List the different types of people or businesses you have worked with. Which did you enjoy most, and which least? Why?").setRequired(true);
  form.addParagraphTextItem().setTitle("Write up to 5 specific problems you would LOVE to solve for the next 5 years. For each, rate your passion (1-10) and your mastery (1-10). Format: Problem – Passion – Mastery").setHelpText("Example: Women 35+ with PCOS who can't lose weight – Passion 9 – Mastery 7").setRequired(true);
  form.addParagraphTextItem().setTitle("Your 3 best client results. For each: who they were, where they started, what you did, what result they got (with numbers), and how long it took.").setRequired(true);
  form.addParagraphTextItem().setTitle("What do your ideal clients typically earn, and how much have they already spent trying to fix this problem (courses, coaches, treatments, agencies, apps)?").setHelpText("Rough ranges are fine, e.g. 'earn ₹1-3 lakh a month, already spent ₹50,000+ on 2 programmes'.").setRequired(true);
  item = form.addMultipleChoiceItem().setTitle("When prospects first come to you, how well do they understand their problem?").setRequired(true);
  item.setChoiceValues(["They know exactly what the problem is and search for a solution by name","They know the symptoms but not the real cause","They don't realise they have this problem until someone points it out","It varies a lot from person to person"]);
  form.addParagraphTextItem().setTitle("Which problems or types of clients do you never want to work with again?").setRequired(false);
  form.addParagraphTextItem().setTitle("Which clients get results fastest and easiest with you? What do they have in common?").setRequired(false);

  // 6. Your ideal client and their words
  form.addPageBreakItem().setTitle("6. Your ideal client and their words").setHelpText("This section is gold for your ads and pages. We need your clients' EXACT words, not a polished summary. Copy-paste real messages wherever you can.");
  form.addParagraphTextItem().setTitle("Describe your best client ever: age, gender, job, income, family situation, city, what their day looks like, and why they were great to work with.").setRequired(true);
  form.addParagraphTextItem().setTitle("When a prospect first speaks to you, what do they say? Write their exact words as best you remember (e.g. 'I've tried everything, nothing sticks').").setRequired(true);
  form.addParagraphTextItem().setTitle("What do you think your ideal client worries about at 11 pm or 2 am about this problem? Write it in their voice.").setRequired(true);
  form.addParagraphTextItem().setTitle("What questions do prospects ask you most often (before and during the sales call)?").setRequired(true);
  form.addParagraphTextItem().setTitle("What have they usually tried before coming to you (apps, diets, courses, agencies, other coaches, medicines, YouTube...)? Why didn't it work?").setRequired(true);
  form.addParagraphTextItem().setTitle("After those attempts failed, what do they now believe about themselves or the problem?").setHelpText("Write it in their words, e.g. 'my metabolism is broken', 'ads don't work in my industry', 'I'm just not disciplined enough'.").setRequired(true);
  form.addParagraphTextItem().setTitle("What usually happens in their life that makes them finally look for help NOW?").setHelpText("e.g. a doctor's report, an upcoming wedding, a bad sales month, a hurtful comment, a photo they hated.").setRequired(false);
  form.addParagraphTextItem().setTitle("In your opinion, what is the REAL thing stopping them, that they usually don't realise?").setRequired(true);
  form.addParagraphTextItem().setTitle("What result do they really want? Describe it the way THEY would, including how they want to feel and what they want others to say about them.").setRequired(true);
  form.addParagraphTextItem().setTitle("What objections do you hear on sales calls? (price, time, spouse, 'I'll think about it', 'will it work for me'...)").setRequired(true);
  form.addParagraphTextItem().setTitle("Real messages from prospects or clients: DMs, WhatsApp chats, comments, reviews, call notes, emails (remove names if you want). Share a Google Drive or Google Doc link.").setHelpText("Put everything in one Google Doc or Drive folder, set access to 'Anyone with the link can view', and paste the link here.").setRequired(false);
  form.addParagraphTextItem().setTitle("Where does your ideal client hang out online? Name specific Facebook groups, subreddits, YouTube channels, Instagram pages, influencers, podcasts, books.").setRequired(false);
  item = form.addMultipleChoiceItem().setTitle("What language does your audience prefer for content and ads?").setRequired(true);
  item.setChoiceValues(["English","Hinglish (Hindi + English)","Hindi","Regional language (please specify in 'Other')","Mix depending on platform"]).showOtherOption(true);

  // 7. Proof and results
  form.addPageBreakItem().setTitle("7. Proof and results").setHelpText("We will never invent numbers or testimonials. Everything we can honestly claim comes from here.");
  form.addParagraphTextItem().setTitle("Your testimonials and case studies: share a Google Drive or Google Doc link. Include names, before/after numbers and timeframes where you have them.").setHelpText("Put everything in one Google Doc or Drive folder, set access to 'Anyone with the link can view', and paste the link here.").setRequired(true);
  item = form.addMultipleChoiceItem().setTitle("Do you have video testimonials where a client states a clear result (a number, a timeframe)?").setRequired(true);
  item.setChoiceValues(["Yes, several","Yes, one or two","Only text/screenshot testimonials","No testimonials yet"]);
  form.addParagraphTextItem().setTitle("Any numbers we can use in a proof bar? (clients served, years, ratings, kg lost in total, revenue generated for clients, followers, media features)").setRequired(false);
  item = form.addMultipleChoiceItem().setTitle("Do we have permission to use client names, photos and results in ads and pages?").setRequired(true);
  item.setChoiceValues(["Yes for all","Yes for some (we'll specify)","No, must be anonymous","Not sure, need to check"]);

  // 8. Your offer
  form.addPageBreakItem().setTitle("8. Your offer").setHelpText("This helps us design an offer that is hard to say no to, and that you can actually deliver.");
  form.addParagraphTextItem().setTitle("What result can you confidently promise a committed client, and in how much time? What is the boldest promise you could honestly stand behind?").setRequired(true);
  form.addParagraphTextItem().setTitle("How long does a typical committed client take to see (a) their first visible result and (b) the full result?").setRequired(true);
  form.addParagraphTextItem().setTitle("What quick win could a new client get in their first 7 days with you?").setRequired(true);
  form.addParagraphTextItem().setTitle("What does the client have to do or give up to get the result? What do they hate doing most in the process?").setRequired(true);
  item = form.addCheckboxItem().setTitle("Which guarantees would you be willing to offer?").setRequired(true);
  item.setChoiceValues(["Money-back guarantee","Conditional guarantee (if they do the work and don't get X, refund)","We keep working with you free until you get the result","Pay only on results / revenue share","Cash compensation if we don't deliver","None, I don't want to offer a guarantee"]);
  form.addParagraphTextItem().setTitle("What assets do you already have that could become part of the offer or bonuses? (templates, recipes, workout plans, scripts, recorded trainings, tools, checklists, community, books)").setRequired(false);
  form.addParagraphTextItem().setTitle("What price would you ideally like to charge, and what is the most you have ever been paid for one client?").setRequired(true);
  item = form.addMultipleChoiceItem().setTitle("Are you open to payment plans / EMIs?").setRequired(true);
  item.setChoiceValues(["Yes","No","Maybe"]);
  form.addParagraphTextItem().setTitle("What is the main reason people who speak to you DON'T buy?").setRequired(true);
  form.addParagraphTextItem().setTitle("Is there a REAL limit we can honestly use to create urgency?").setHelpText("e.g. only X new clients a month, fixed cohort start dates, a price increase on a set date, bonuses for the first N people. We only use limits that are true.").setRequired(false);

  // 9. Competition and your beliefs
  form.addPageBreakItem().setTitle("9. Competition and your beliefs").setHelpText("Strong opinions make strong positioning and bold ads.");
  form.addParagraphTextItem().setTitle("Name 3-5 competitors or popular names in your space (with links). What do they promise and charge, if you know?").setRequired(true);
  form.addParagraphTextItem().setTitle("What do you dislike about how others in your industry sell or deliver? What do they get wrong?").setRequired(true);
  form.addParagraphTextItem().setTitle("What do most coaches in your field make clients do, that you refuse to make them do? (e.g. no strict diets, no 2-hour gym sessions, no posting daily, no cold calling)").setRequired(true);
  form.addParagraphTextItem().setTitle("What do you believe about your field that most people would disagree with?").setRequired(true);
  form.addParagraphTextItem().setTitle("What has changed recently in your field, or in the world, that makes the old way of solving this problem stop working?").setHelpText("e.g. new research, AI, changed lifestyles or work patterns, platform or algorithm changes, rising costs.").setRequired(false);
  form.addParagraphTextItem().setTitle("Which stage of the journey do you serve best? (e.g. complete beginners, people stuck after initial progress, people who already succeeded and want the next level)").setRequired(true);

  // 10. Marketing, ads and calls
  form.addPageBreakItem().setTitle("10. Marketing, ads and calls").setHelpText("So the ads, page and videos fit how you work.");
  form.addParagraphTextItem().setTitle("Have you run paid ads before? What happened?").setRequired(false);
  item = form.addMultipleChoiceItem().setTitle("What daily ad budget are you comfortable starting with?").setRequired(true);
  item.setChoiceValues(["Under ₹1,000/day","₹1,000 – ₹3,000/day","₹3,000 – ₹5,000/day","₹5,000 – ₹10,000/day","Above ₹10,000/day"]);
  form.addScaleItem().setTitle("How comfortable are you on camera?").setRequired(true).setBounds(1, 10).setLabels("Very uncomfortable", "Love it");
  item = form.addCheckboxItem().setTitle("Which ad formats are you willing to shoot? (tick all)").setRequired(true);
  item.setChoiceValues(["Talking head","Two-person skit / conversation","Whiteboard explanation","Podcast-style clip","Street / public interview","Client testimonial video","Green-screen reaction","Behind-the-scenes / day in the life"]);
  form.addParagraphTextItem().setTitle("The call prospects book: is it free or paid? How long? On Zoom, Google Meet or phone? Who takes it (you or a sales person)?").setRequired(true);
  form.addParagraphTextItem().setTitle("Do you already have a VSL, landing page, webinar or lead magnet? Share links.").setRequired(false);
  form.addParagraphTextItem().setTitle("Is there anything we must NOT say or promise? (regulatory limits, things you're uncomfortable with, words you hate)").setRequired(false);

  // 11. Working with us
  form.addPageBreakItem().setTitle("11. Working with us").setHelpText("This section is for our team, not for your foundation. Please be completely honest: it helps us improve. These answers are never used in your marketing.");
  form.addParagraphTextItem().setTitle("What made you want to work with us?").setRequired(true);
  form.addParagraphTextItem().setTitle("What finally pushed you to book a call?").setRequired(true);
  item = form.addCheckboxItem().setTitle("What were your biggest hesitations before joining? (tick all that apply)").setRequired(true);
  item.setChoiceValues(["Price","Trust: whether you would really deliver","Timing: whether now was the right time","Whether it would work in my niche","The time I would need to put in","No real hesitation"]).showOtherOption(true);
  form.addParagraphTextItem().setTitle("Tell us more about those hesitations. What almost stopped you, and what helped you get past it?").setRequired(false);
  form.addParagraphTextItem().setTitle("There are hundreds of other agencies like ours. Why did you choose us?").setRequired(true);
  form.addParagraphTextItem().setTitle("In your opinion, what are the most valuable parts of the programme that you didn't realise were included until our call?").setRequired(true);

  // 12. Anything else
  form.addPageBreakItem().setTitle("12. Anything else").setHelpText("Last one.");
  form.addParagraphTextItem().setTitle("Anything else we should know that would help us build your foundation? Fears, ideas, things you've always wanted to try.").setRequired(false);

  Logger.log("Edit the form: " + form.getEditUrl());
  Logger.log("Send to clients: " + form.getPublishedUrl());
  Logger.log("Tip: in the form's Responses tab, link it to a Google Sheet. Download a client's row as CSV and import it into the Foundation Builder.");
}
