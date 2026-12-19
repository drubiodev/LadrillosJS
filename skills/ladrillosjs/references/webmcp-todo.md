# WebMCP todo component

Register this component as `todo-app` using the [WebMCP guide](./23-webmcp.md).

```html
<section>
  <h1>My todos</h1>
  <form onsubmit="addFromInput(event)">
    <label for="new-todo">New todo</label>
    <input id="new-todo" $bind="newTodo" placeholder="What needs to be done?" maxlength="200" required />
    <button type="submit">Add</button>
  </form>

  <ul>
    <for each="todo in todos" key="todo.id">
      <li>
        <span>{todo.completed ? "Done:" : "Open:"} {todo.text}</span>
        <if condition="!todo.completed">
          <button type="button" onclick="completeTodo(todo.id)">Complete</button>
        </if>
      </li>
    </for>
  </ul>
</section>

<script>
  let newTodo = "";
  let todos = [];
  let nextId = 1;

  function addFromInput(event) {
    event.preventDefault();
    if (!newTodo.trim()) return;
    addTodo(newTodo);
    newTodo = "";
  }

  /**
   * Adds a todo to the list.
   * @webmcp add_todo
   * @webmcpWrite
   * @webmcpUntrustedContent
   * @param {string} text - The task to add (1 to 200 characters).
   * @returns {object} The created todo.
   */
  function addTodo(text) {
    if (typeof text !== "string" || text.length > 200 || !text.trim()) {
      throw new Error("Todo text must be a non-empty string of at most 200 characters.");
    }

    const todo = { id: nextId++, text: text.trim(), completed: false };
    todos = [...todos, todo];
    return { ...todo };
  }

  /**
   * Marks a todo as completed.
   * @webmcp complete_todo
   * @webmcpWrite
   * @webmcpUntrustedContent
   * @param {integer} id - ID of the todo to complete.
   * @returns {object} The completed todo.
   */
  function completeTodo(id) {
    if (!Number.isSafeInteger(id) || id < 1) throw new Error("Invalid todo ID.");
    const todo = todos.find((item) => item.id === id);
    if (!todo) throw new Error(`Todo ${id} not found.`);

    const updated = { ...todo, completed: true };
    todos = todos.map((item) => item.id === id ? updated : item);
    return { ...updated };
  }

  /**
   * Returns all todos and their completion status.
   * @webmcp list_todos
   * @webmcpReadOnly
   * @webmcpUntrustedContent
   * @returns {object[]} The current todos.
   */
  function listTodos() {
    return todos.map((todo) => ({ ...todo }));
  }

  /**
   * Logs a greeting message.
   * @webmcp say_hi
   * @webmcpWrite
   */
  function sayHi() {
    console.log("Hi!");
    return { greeted: true };
  }
</script>

<style>
  :host {
    display: block;
  }

  form {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: .5rem;
  }

  input {
    flex: 1;
    min-width: 12rem;
  }

  input,
  button {
    font: inherit;
    padding: .35rem .5rem;
  }

  li {
    margin: .5rem 0;
  }

  li button {
    margin-left: .5rem;
  }
</style>
```
