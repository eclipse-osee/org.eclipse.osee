#
# Copyright (c) 2024 Boeing
#
# This program and the accompanying materials are made
# available under the terms of the Eclipse Public License 2.0
# which is available at https://www.eclipse.org/legal/epl-2.0/
#
# SPDX-License-Identifier: EPL-2.0
#
# Contributors:
#     Boeing - initial API and implementation
# 
_ATTRS = {
    "osee_url": attr.string(
        default = "",
    ),
    "branch_id": attr.string(
        default = "",
    ),
    "sha256": attr.string(
        default = "",
    ),
}

# note generated repositories default to @plconfig
def _product_line_config_impl(ctx):
    user = (
        ctx.getenv("OSEE_USER", "") or
        ctx.getenv("USERNAME", "") or
        ctx.getenv("USER", "") or
        "3333"
    )
    base_url = ctx.attr.osee_url.rstrip("/")
    url = base_url + "/orcs/branch/" + ctx.attr.branch_id + "/applic/bazel"
    ctx.report_progress(
        "Fetching OSEE Product Line Configuration from " + url + " as user " + user,
    )
    if ctx.attr.sha256 or not url.startswith("http://"):
        download_kwargs = {
            "url": url,
            "headers": {"Authorization": "Basic " + user},
            "type": "zip",
        }
        if ctx.attr.sha256:
            download_kwargs["sha256"] = ctx.attr.sha256
        ctx.download_and_extract(**download_kwargs)
    else:
        # Bazel 8 blocks unpinned plain http:// in download_and_extract; fetch via curl for dynamic local/E2E HTTP servers.
        curl = ctx.which("curl")
        if not curl:
            fail("curl is required to fetch unpinned http:// OSEE plconfig URLs; provide sha256 or use https://")
        res = ctx.execute([curl, "-fsSL", "-H", "Authorization: Basic " + user, "-o", "plconfig.zip", "--", url])
        if res.return_code != 0:
            fail("Failed to fetch OSEE Product Line Configuration from %s (exit %d): %s" % (url, res.return_code, res.stderr))
        ctx.extract(archive = "plconfig.zip")
        ctx.delete("plconfig.zip")
    ctx.report_progress("OSEE Product Line Configuration downloaded. Please run your build again.")

product_line_config = repository_rule(
    implementation = _product_line_config_impl,
    attrs = _ATTRS,
)
