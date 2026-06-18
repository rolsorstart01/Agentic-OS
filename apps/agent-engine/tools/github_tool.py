"""GitHub integration tools using PyGithub."""
from github import Github, GithubException
from tools.registry import register
from config import settings

_client: Github | None = None


def _get_client() -> Github:
    global _client
    if not _client:
        if not settings.github_token:
            raise ValueError("GITHUB_TOKEN not configured")
        _client = Github(settings.github_token)
    return _client


@register("github_list_repos")
async def github_list_repos(org: str | None = None) -> list[dict]:
    g = _get_client()
    repos = g.get_organization(org).get_repos() if org else g.get_user().get_repos()
    return [{"name": r.name, "full_name": r.full_name, "url": r.html_url} for r in repos]


@register("github_list_issues")
async def github_list_issues(repo: str, state: str = "open") -> list[dict]:
    g = _get_client()
    r = g.get_repo(repo)
    return [{"number": i.number, "title": i.title, "state": i.state, "url": i.html_url}
            for i in r.get_issues(state=state)]


@register("github_create_pr")
async def github_create_pr(
    repo: str, title: str, body: str, head: str, base: str = "main"
) -> dict:
    g = _get_client()
    r = g.get_repo(repo)
    pr = r.create_pull(title=title, body=body, head=head, base=base)
    return {"number": pr.number, "url": pr.html_url, "state": pr.state}


@register("github_comment")
async def github_comment(repo: str, issue_number: int, body: str) -> dict:
    g = _get_client()
    r = g.get_repo(repo)
    issue = r.get_issue(issue_number)
    comment = issue.create_comment(body)
    return {"id": comment.id, "url": comment.html_url}
