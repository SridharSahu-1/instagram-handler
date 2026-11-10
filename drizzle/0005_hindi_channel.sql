INSERT INTO settings(key,value) VALUES ('brand', $profile${
  "niche": "Fun Hindi explainers connecting current trends to science, technology, everyday life and human behaviour",
  "audience": "Hindi-speaking curious learners who enjoy clear, entertaining explanations with relatable everyday examples",
  "language": "Hindi",
  "timezone": "Asia/Kolkata",
  "pillars": ["Science and space", "Technology and AI", "Psychology and human behaviour", "Everyday science and systems", "History and culture"],
  "tone": "Playful, informative and accurate. Use a verified recent trend as the hook, a funny relatable analogy, a simple explanation and one memorable takeaway. Distinguish reporting from interpretation; never invent dates, facts or statistics.",
  "color": "#e7814f",
  "narrator": "Warm, expressive Hindi storyteller with natural pacing and clear pronunciation",
  "facePreference": "faceless"
}$profile$::jsonb)
ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=now();
