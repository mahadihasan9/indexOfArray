#include <array>
#include <string>
#include <vector>

int main() {
    int numbers[] = {10, 20, 30, 40, 50};
    int grid[2][3] = {{1, 2, 3}, {4, 5, 6}};
    int cube[2][2][2] = {{{1, 2}, {3, 4}}, {{5, 6}, {7, 8}}};
    std::vector<int> vec = {7, 8, 9};
    std::array<int, 3> arr = {100, 200, 300};
    std::vector<std::vector<int>> matrix = {{1, 2}, {3, 4}};
    const char* greeting = "hello";
    std::string name = "world";

    // No literal initializer: only the declared shape is known.
    int runtime[5];

    (void)numbers;
    (void)grid;
    (void)cube;
    (void)vec;
    (void)arr;
    (void)matrix;
    (void)greeting;
    (void)name;
    (void)runtime;
    return 0;
}
