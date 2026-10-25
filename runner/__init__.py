"""qcobrain runner: drive any model (Ollama or Claude) against the brain with the rules enforced in code.

Three things the prompt cannot guarantee and this package does:
  guards  - where a model may write (runner/tools.py)
  gate    - every answer goes through CiteGate before and after the model (runner/session.py)
  checks  - the runner reports what actually changed, not what the model says changed
"""
