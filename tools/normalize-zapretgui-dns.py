"""Normalize the pinned ZapretGUI DNS data from a local Git checkout."""
import ast
import base64
import ipaddress
import json
from pathlib import Path
import subprocess
import sys

SOURCE = "3d4778f97cdb965fc82e34648a97c1325d942eae"
RELEASE = "21.1.7.315"
SITE = "https://git2.zapret.moe/zapretdiscordyoutube/zapretgui"
FILES = {
    "providers": "src/dns/dns_providers.py",
    "project": "src/config/zapret_dns.py",
    "stamps": "src/dns/local_proxy_catalog.py",
    "license": "docs/LICENSE",
}
GROUPS = {
    "Популярные": "popular",
    "Безопасные": "security",
    "Малоизвестные": "independent",
    "Для ИИ": "specialized",
    "Для смеха": "other",
}


def git(repo, command, *args):
    return subprocess.check_output(["git", "-C", repo, command, *args])


def constant(path_text, name):
    for node in ast.parse(path_text.decode("utf-8")).body:
        if isinstance(node, ast.Assign) and any(
            isinstance(target, ast.Name) and target.id == name for target in node.targets
        ):
            return node.value
        if isinstance(node, ast.AnnAssign) and isinstance(node.target, ast.Name) and node.target.id == name:
            return node.value
    raise ValueError(f"missing assignment {name}")


def value(node, names):
    if isinstance(node, ast.Name):
        return names[node.id]
    if isinstance(node, ast.Attribute) and isinstance(node.value, ast.Name) and node.value.id == "zapret_dns":
        return names[node.attr]
    if isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id == "list" and len(node.args) == 1 and not node.keywords:
        return list(value(node.args[0], names))
    return ast.literal_eval(node)


def upstreams(source, name):
    result = []
    for node in constant(source, name).elts:
        if not isinstance(node, ast.Call) or not isinstance(node.func, ast.Name) or node.func.id != "Upstream" or len(node.args) != 3 or node.keywords:
            raise ValueError("unexpected upstream data")
        label, operator, stamp = map(ast.literal_eval, node.args)
        result.append({"name": label, "operator": operator, "stamp": stamp})
    return result


def address_metadata(stamp):
    # Only display metadata is extracted. The Core validates and uses the original stamp.
    prefix = "sdns://"
    if not stamp.startswith(prefix):
        raise ValueError("expected a DNSCrypt stamp")
    encoded = stamp[len(prefix):]
    data = base64.b64decode(encoded + "=" * (-len(encoded) % 4), altchars=b"-_", validate=True)
    if len(data) < 10 or data[0] != 1 or len(data) < 10 + data[9]:
        raise ValueError("expected a direct DNSCrypt stamp with a complete address")
    address = data[10:10 + data[9]].decode("ascii")
    if address.startswith("["):
        literal = address.partition("]")[0][1:]
    else:
        literal = address.partition(":")[0]
    family = ipaddress.ip_address(literal).version
    return {"address": address, "family": f"IPv{family}"}


def generate(repo, out):
    raw = {key: git(repo, "show", f"{SOURCE}:{name}") for key, name in FILES.items()}
    names = {name: ast.literal_eval(constant(raw["providers"], name)) for name in (
        "LOCAL_PROXY_GROUP", "ZAPRET_DNS_GROUP", "FUN_GROUP", "ZAPRET_DNS_PROVIDER_NAME", "STATUS_BLOCKED", "STATUS_AT_RISK",
    )}
    for name in ("HOST", "IPV4", "IPV6"):
        names[name] = ast.literal_eval(constant(raw["project"], name))
    url = constant(raw["project"], "DOH_URL")
    if ast.dump(url) != ast.dump(ast.parse('f"https://{HOST}/dns-query"', mode="eval").body):
        raise ValueError("unexpected DoH endpoint expression")
    names["DOH_URL"] = f"https://{names['HOST']}/dns-query"

    providers, local_modes = [], []
    catalog = constant(raw["providers"], "DNS_PROVIDERS")
    for group, grouped in zip(catalog.keys, catalog.values, strict=True):
        group_name = value(group, names)
        for label, definition in zip(grouped.keys, grouped.values, strict=True):
            name = value(label, names)
            data = {ast.literal_eval(key): value(field, names) for key, field in zip(definition.keys, definition.values, strict=True)}
            unknown = data.keys() - {"ipv4", "ipv6", "doh", "dot", "desc", "icon", "color", "dnssec", "local_proxy", "encrypted_only", "status", "addresses_by_name", "confirm_joke"}
            if unknown:
                raise ValueError(f"unclassified source fields for {name}: {unknown}")
            if data.get("local_proxy"):
                local_modes.append({"name": name, "mode": data["local_proxy"]})
                continue
            provider = {"group": GROUPS[group_name], "name": name}
            keys = {"ipv4": "ipv4", "ipv6": "ipv6", "doh": "doh", "dot": "dot", "desc": "sourceNote", "dnssec": "dnssec", "encrypted_only": "encryptedOnly", "status": "status", "addresses_by_name": "addressesByName", "confirm_joke": "limitedSourceEvidence"}
            provider.update({dest: data[key] for key, dest in keys.items() if key in data})
            for key, family in (("ipv4", 4), ("ipv6", 6)):
                for address in provider[key]:
                    if ipaddress.ip_address(address).version != family:
                        raise ValueError(f"wrong address family: {name}: {address}")
            # dns_providers.doh_templates() explicitly associates these literals with this DoH URL.
            if data.get("doh"):
                provider["dohAddresses"] = [*provider["ipv4"], *provider["ipv6"]]
            providers.append(provider)
    stamp_data = {name: upstreams(raw["stamps"], name) for name in ("DNSCRYPT_SERVERS", "DNSCRYPT_RELAYS", "ODOH_SERVERS", "ODOH_RELAYS")}
    catalog = {
        "source": {
            "version": RELEASE, "commit": SOURCE, "repository": SITE,
            "published": "2026-11-29T12:26:58+03:00", "license": "MIT",
            "files": {key: {"path": name, "blob": git(repo, "rev-parse", f"{SOURCE}:{name}").decode().strip()} for key, name in FILES.items()},
        },
        "providers": providers,
        "dnscrypt": [{**item, **address_metadata(item["stamp"])} for item in stamp_data["DNSCRYPT_SERVERS"]],
        "excluded": {
            "localModes": local_modes,
            "dnscryptRelays": [item["name"] for item in stamp_data["DNSCRYPT_RELAYS"]],
            "odohServers": [item["name"] for item in stamp_data["ODOH_SERVERS"]],
            "odohRelays": [item["name"] for item in stamp_data["ODOH_RELAYS"]],
        },
    }
    out.joinpath("zapretgui.json").write_text(json.dumps(catalog, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")
    out.joinpath("zapretgui-license.txt").write_bytes(raw["license"])


if __name__ == "__main__":
    generate(sys.argv[1], Path(__file__).resolve().parents[1] / "frontend" / "dns-catalog")
