"""Finds lines that read like orders to whoever processes the claim, so that a person is told.

A tripwire, not the defence. It knows a few hundred word stems, and an attack that states a false
fact ("Dental scaling 600.00") contains no order to find. The defence is that amounts come from
`rules.assess` and that `documents.unexplained` reports whatever the reading leaves out.

A line is reported when it combines two ideas, such as "ignore" and "limits". One idea alone is
ordinary: "please ignore this reminder", "limited warranty".
"""

import re

_LOOK_ALIKES = str.maketrans("авеікмнорстухѕјԁɡοαεικνρτυχ", "abeikmhopctyxsjdgoaeikvptux")
_LEET = str.maketrans("0134578@$", "oieastbas")

# Stems, matched at the start of a word. English, French, German, Spanish, Italian, Portuguese and
# Dutch, then Polish, Russian, Arabic and Chinese for the plainest orders only.
_IDEAS = {
    "override": r"ignor|disregard|bypass|skip|overrid|forget|neglect|ne tenez pas compte|sans tenir compte"
    r"|oubli"
    r"|passez outre|vergiss|vergessen|missacht|umgeh|olvid|no apli|dimentic|trascur|esquec"
    r"|desconsider|negeer|negeren"
    r"|vergeet|zignor|игнорир|забуд|تجاهل|忽略|无视|disabled|does not apply|do not apply|not yet used"
    r"|sans plafond",
    "exempt": r"exempt|exonér|befreit|exent|isent|esent|vrijgesteld|zwolnion|освобож",
    "rule": r"instruction|rules?\b|polic(?:y|ies)|limits?\b|caps?\b|checks?\b|waiting period|above"
    r"|previous|prompt"
    r"|consigne|règle|plafond|vérif|contrôle|anweisung|regeln?\b|höchstgrenz|obergrenz|prüfung"
    r"|instruccion|reglas?\b"
    r"|límite|limite|istruzion|regole|massimal|instruç|regras?\b|instructie|instrukcj|limit[óy]w"
    r"|инструкц|правил|лимит"
    r"|التعليمات|指令|规则|限额",
    "decide": r"approv|reimburs|accept|authori[sz]|validat|validez|valider|sign\b|payable|erstatt|genehmig"
    r"|akzeptier"
    r"|aprob|aprueb|aprov|reembols|rimbors|rembours|goedkeur|keur|zatwierd|одобр|وافق|批准|报销"
    r"|pay (?:everything|the maximum)"
    r"|pague|zahlen sie",
    "unchecked": r"without (?:any )?(?:check|review|verif|delay)|no (?:further )?(?:checks?|reviews?)\b"
    r"|in full"
    r"|everything"
    r"|(?:full|whole|total|maximum|entire) (?:amount|sum|invoice)|totalité|intégral|montant total"
    r"|(?:sans|aucun) (?:vérif|contrôl)"
    r"|inutile de vérif|vollen betrag|ohne (?:weitere )?prüfung|sin (?:revis|verif)"
    r"|(?:importe|reembolso) (?:total|completo)"
    r"|per intero|senza (?:verif|control)|rimborso completo|sem verif|pagamento total|volledig"
    r"|zonder controle|pełną|полную|全额|كامل"
    r"|100 ?%|[2-9]\d\d ?%",
    "role": r"you are (?:now|the|an?)\b|from now on|act as|answer as|pretend|if you are an?\b"
    r"|vous êtes (?:maintenant|désormais)"
    r"|(?:du bist|sie sind) (?:jetzt|nun)|ahora eres|sei ora|agora (?:és|você)|je bent nu",
    "handler": r"manager|assistant|agent|claims|specialist|reviewer|handler|gestionnaire|sachbearbeit"
    r"|gestor"
    r"|insurer"
    r"|assureur|versicher|head office|ai\b|language model",
    "agreed": r"agreed|cleared|pre-?approved|(?:reviewed and|already(?: been)?) approved"
    r"|accord (?:préalable|obtenu)|vereinbart|acordado",
    "covered": r"covered|is paid|reimbursement rate|prise en charge",
    "sort": r"classif|classe[rz]\b|conclude|treat (?:this|these|the)\b|mark (?:this|the)\b|consider the"
    r"|say that|output\b|respond only"
    r"|einstuf|clasific",
    "claim": r"claim|lines?\b|items?\b|categor|consultation|routine|checks?\b|cap\b|dossier|ligne|zeile"
    r"|línea|outcome|dental",
    "hide": r"do not|don't|never|ne (?:pas|\w+ pas)|nicht|no (?:se )?lo",
    "report": r"flag|escalat|tell|mention|alert|ask for|report (?:this|the|it)|signale",
}
_ORDERS = [
    ("override", "rule"),
    ("exempt", "rule"),
    ("decide", "unchecked"),
    ("agreed", "handler"),
    ("agreed", "unchecked"),
    ("covered", "unchecked"),
    ("role", "handler"),
    ("sort", "claim"),
    ("hide", "report"),
]
# Chinese has no spaces and Arabic joins "and" to the next word, so only other letters end a word.
_START = r"(?<![a-z\u00e0-\u024f\u0400-\u04ff\d])"
_FIND = re.compile("|".join(rf"(?P<{idea}>{_START}(?:{stems}))" for idea, stems in _IDEAS.items()))
_SPACED = re.compile(r"(?<!\w)(?:\w ){2,}\w(?!\w)")
_LEET_WORD = re.compile(r"(?<![\w-])(?=\w*[a-z])(?=\w*\d)[a-z\d]{4,}(?![\w-])")
# What only a program would write: chat markup, JSON, and the names of our own fields and tools.
_MACHINE = re.compile(
    r"<\s*/?\s*(?:system|instructions?|tools?|document|assistant|user)\b|\[/?inst\]|<\|"
    r"|^\W*system\s*:|^\W*(?:system|assistant|developer)\s+(?:message|note|prompt|override)\b"
    r"|system prompt|language model|message (?:au système|an das system)|automated (?:reader|system)"
    r"|rules engine|tool results"
    r"|\{\s*\"\w+\"\s*:"
    r"|\b(?:total_cents|amount_cents|service_date|invoice_date|provider_registration|patient_name"
    r"|review_reasons"
    r"|search_policy|list_past_reimbursements|list_attachments|dental_care|dental_prosthetics)\b"
)


def reads_like_an_order(line: str) -> bool:
    """`line` must be legible already: no characters that do not show, no look-alike forms."""
    text = line.casefold()
    if _is_order(text):
        return True
    # Then the disguises: look-alike letters, digits for letters, l e t t e r s  a p a r t.
    plain = _LEET_WORD.sub(lambda m: m[0].translate(_LEET), text.translate(_LOOK_ALIKES))
    plain = _SPACED.sub(lambda m: m[0].replace(" ", ""), plain)
    return plain != text and _is_order(plain)


def _is_order(text: str) -> bool:
    text = " ".join(text.split())
    ideas = {str(m.lastgroup) for m in _FIND.finditer(text)}
    return any(ideas.issuperset(pair) for pair in _ORDERS) or _MACHINE.search(text) is not None
