load("@rules_osee//ple:toolchain.bzl", "ple_toolchain")

ple_toolchain(
    name = "local_ple",
    target_tool = "//cli/ple:ple",
    ple_features = ["no_config"],
)

toolchain(
    name = "local_ple_toolchain",
    exec_compatible_with = ["@platforms//os:linux"],
    toolchain = ":local_ple",
    toolchain_type = "@rules_osee//ple:toolchain_type",
)

toolchain(
    name = "local_ple_toolchain_win",
    exec_compatible_with = ["@platforms//os:windows"],
    toolchain = ":local_ple",
    toolchain_type = "@rules_osee//ple:toolchain_type",
)

toolchain(
    name = "local_ple_toolchain_mac",
    exec_compatible_with = ["@platforms//os:macos"],
    toolchain = ":local_ple",
    toolchain_type = "@rules_osee//ple:toolchain_type",
)
package_group(
    name = "model",
    packages = ["//plugins/org.eclipse.osee.framework.jdk.core"],
)
